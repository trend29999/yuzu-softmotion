"""Run a synthetic asymmetric, two-topology mesh transfer on the CPU."""
import argparse
from pathlib import Path
import numpy as np
import torch
from scipy.spatial.transform import Rotation

from softmotion.rig import Patch,save_profiles
from softmotion.model import SoftMotion
from softmotion.studio import Studio


def surface(nx,ny,sign,depth,drop):
    u,v=np.meshgrid(np.linspace(-1.,1.,nx),np.linspace(-1.,1.,ny))
    z=depth*np.maximum(0.,1-u**2-(v+drop)**2)**.65
    return np.stack([sign*(.086+.098*u),.113*v,.057+z],-1).reshape(-1,3)


def main(out,model):
    torch.set_num_threads(3)
    out.mkdir(parents=True,exist_ok=True)
    left=surface(31,33,1,.117,.20)
    right=surface(43,35,-1,.081,.03)
    np.savez(out/'selected.npz',left=left,right=right)
    patches=[Patch.fit(p,s) for p,s in ((left,'left'),(right,'right'))]
    save_profiles(out/'yuzu-profile.json',*patches)
    time=np.arange(300)/60
    phase=np.sin(np.pi*np.clip((time-.2)/2.1,0,1))**2
    torso=Rotation.from_euler('YXZ',np.stack((.48*phase,.4*phase,1.1*phase),1)).as_matrix()
    pelvis=np.broadcast_to(np.eye(3),torso.shape)
    a=np.pi*.86*phase
    local=np.stack((np.sin(a),-np.cos(a),np.zeros_like(a)),1)
    arm=np.einsum('tij,tj->ti',torso,local)
    drives=np.stack([patches[0].inputs(torso,arm_direction=arm,pelvis=pelvis),
                     patches[1].inputs(torso,pelvis=pelvis)])
    if model is None:
        drives=np.pad(drives,((0,0),(0,0),(0,2)))
        net=Studio.load()
    else:
        net=SoftMotion.load(model)
    with torch.inference_mode():
        fields=net(torch.from_numpy(drives)).numpy()
    offsets={p.side:p.offsets(f) for p,f in zip(patches,fields)}
    for p in patches:
        d=offsets[p.side]
        assert np.isfinite(d).all() and np.max(abs(d[-1]))<.0001
        assert np.max(abs(d[:,p.mask==0]))==0
        print(p.side,len(p.uv),'vertices, peak',round(np.linalg.norm(d,axis=-1).max()*1000,2),'mm')
    np.savez_compressed(out/'offsets.npz',**offsets)
    print('Saved torso-space offsets in metres and yuzu-profile.json in',out)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,default=Path('work/transfer'))
    parser.add_argument('--model',type=Path,help='Use a legacy 2.0 checkpoint instead of Studio 2.1')
    args=parser.parse_args()
    main(args.out,args.model)
