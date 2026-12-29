"""Check the demo's actual 60 Hz controller against the synthetic simulator.

Run from the project root after npm ci and installing requirements.txt.
The model is fixed. These are scene diagnostics, separate from held-out tests.
"""
import argparse
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

import numpy as np
from softmotion.teacher import simulate


def measure(directory):
    info=json.loads((directory/'cases.json').read_text())
    frames=info['frames']
    cases=info['cases']
    def read(key,width):
        return np.fromfile(directory/(key+'.bin'),dtype='<f4').reshape(len(cases)*2,frames,width)
    x=read('x',22)
    y=read('y',243)
    config=json.loads(Path('config.json').read_text())['input']
    # Apply the same input domain limits used in the runtime before comparing.
    bounded=np.clip(x,np.array(config['min'],'f'),np.array(config['max'],'f'))
    ref=simulate(bounded)
    if not (np.isfinite(y).all() and np.isfinite(ref).all()):
        raise ValueError('Unstable field')
    def norms(vec):
        return np.linalg.norm(vec.reshape(len(cases),2,frames,81,3),axis=-1)
    errors=norms(y-ref)
    end=norms(y)[:,:,-1]
    def rms(x):
        return float(np.sqrt(np.mean(x*x,dtype=np.float64)))
    def group(which):
        e=errors[which]
        active=e[:,:,:240]
        return {'combinations':len(active),'active_rmse_mm':rms(active),
                'p95_mm':float(np.quantile(active,.95)),'max_mm':float(active.max()),
                'hold_rmse_mm':rms(e[:,:,80:100]),'contact_rmse_mm':rms(e[:,:,100:155]),
                'release_rmse_mm':rms(e[:,:,155:186]),'return_rmse_mm':rms(e[:,:,186:240]),
                'final_max_prediction_mm':float(end[which].max())}
    poses=np.array([c['pose'] for c in cases])
    manual=poses=='manual'
    test={'frames':frames,'fps':60,'sides_per_case':2,'active_frames':[0,240],
          'clipped_input_frames':int(np.any(x!=bounded,axis=-1).sum()),
          'presets':group(~manual),'manual':group(manual),
          'by_pose':{k:group(poses==k) for k in sorted(set(poses)-{'manual'})}}
    test['preset_rmse_mm']={c['name']+'/'+c['pose']:rms(errors[i,:,:240])
                            for i,c in enumerate(cases) if c['name']!='manual'}
    if end.max()>.001:raise ValueError('Expected the released demo to settle')
    return test


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--out',type=Path,default=Path('work/poses.json'))
    args=p.parse_args()
    with TemporaryDirectory() as tmp:
        subprocess.run(['node','tools/scenes.mjs',tmp],check=True)
        report=measure(Path(tmp))
    args.out.parent.mkdir(exist_ok=True,parents=True)
    args.out.write_text(json.dumps(report,indent=2)+'\n',encoding='utf8',newline='\n')
    for k in ('presets','manual'):print(k,report[k])


if __name__=='__main__':main()
