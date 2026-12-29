"""Build the local synthetic dataset. The public release includes the generator."""
import argparse
import json
from pathlib import Path
import time
import numpy as np
from .teacher import simulate, DOF
from .drives import FRAMES, inputs, SEEDS, HELD, CHALLENGES, EXCLUSION_RADIUS

SIZES = dict(train=24576, valid=768, test=1024, challenge=1024)


def generate(directory, sizes):
    directory.mkdir(exist_ok=True,parents=True)
    spectrum = np.zeros((DOF,DOF),dtype=np.float64)
    separation={}
    for split,count in sizes.items():
        started = time.perf_counter()
        drives = inputs(split,count)
        dist=np.linalg.norm(drives[:,0,None,10:16]-HELD[None],axis=-1).min(axis=1)
        if split=='challenge':
            assert np.max(dist)==0
        else:
            assert np.min(dist)>EXCLUSION_RADIUS
            separation[split]=float(np.min(dist))
        np.save(directory / f'{split}-x.npy',drives)
        output = np.lib.format.open_memmap(directory / f'{split}-y.npy',dtype='float32',
                       mode='w+',shape=(count,FRAMES,DOF))
        for i in range(0,count,256):
            values = simulate(drives[i:i+256])
            if not np.isfinite(values).all() or np.abs(values).max()>150:
                raise ValueError(f'Unstable simulation at batch {i} in {split}')
            output[i:i+len(values)]=values
            if split=='train':
                # Origin-preserving (uncentred) spatial basis. Train clips only.
                a=values.reshape(-1,DOF).astype('float64')
                spectrum+=a.T@a
            if i%2048==0:
                print(split, i+len(values), '/',count,flush=True)
        output.flush()
        print(split,round(time.perf_counter()-started,1),'s, max component mm',
              round(float(np.abs(output).max()),3),flush=True)
        del output
    vals,vecs=np.linalg.eigh(spectrum)
    vals=vals[::-1]
    vecs=vecs[:,::-1].copy()
    # Orient each vector reproducibly regardless of LAPACK sign convention.
    vecs*=np.sign(vecs[np.argmax(abs(vecs),axis=0),np.arange(DOF)])
    np.save(directory/'basis.npy',vecs.astype('float32'))
    summary=dict(clips=sizes,seeds=SEEDS,frames=FRAMES,held_out_profiles=HELD.shape[0],
                 held_out_tasks=CHALLENGES,exclusion_radius=EXCLUSION_RADIUS,minimum_distance=separation,
                 training_energy_retained={str(n):float(vals[:n].sum()/vals.sum()) for n in (12,24,32,48,64,96)})
    print(summary)
    (directory/'dataset.json').write_text(json.dumps(summary,indent=2)+'\n')


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--data',type=Path,default=Path('work/data'))
    ap.add_argument('--smoke',action='store_true')
    args=ap.parse_args()
    generate(args.data,dict(train=64,valid=16,test=16,challenge=16) if args.smoke else SIZES)
