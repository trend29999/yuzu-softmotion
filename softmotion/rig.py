"""Fit and drive user-selected regions of an arbitrary mesh in torso space.

Use metres, a Y-up frame with +X toward the wearer's left and +Z forward.
Input points must cover just one contiguous front patch in neutral pose,
including its boundary. This module never reads textures or sends data.
"""
from dataclasses import dataclass
from pathlib import Path
import argparse
import json
import numpy as np

from .drives import FPS


def _array(x):
    a=np.asarray(x,dtype=np.float64)
    if not np.isfinite(a).all(): raise ValueError('Expected finite coordinates')
    return a


def _rotations(x):
    r=_array(x)
    if (r.ndim!=3 or r.shape[1:]!=(3,3) or not len(r)
        or not np.allclose(r.transpose(0,2,1)@r,np.eye(3),atol=1.e-4)
        or np.min(np.linalg.det(r))<.999):
        raise ValueError('Expected proper local-to-world rotation matrices [time,3,3]')
    return r


def _smooth(v):
    x=np.clip(v,0,1)
    return x*x*(3-2*x)


@dataclass
class Patch:
    side: str
    profile: np.ndarray
    centre: np.ndarray
    half_size: np.ndarray
    uv: np.ndarray
    mask: np.ndarray
    clipped: tuple

    @property
    def sign(self):
        return 1 if self.side=='left' else -1

    @classmethod
    def fit(cls,vertices,side,*,mask=None,profile=None,midline=0.,wall_z=None):
        """Estimate six normalized shape controls from a selected surface.

        This is a geometric initialization. Anatomical properties and material
        stiffness cannot be identified from the surface. A tuned six-vector
        may be supplied as profile. Coordinates are never recentered in place.
        """
        v=_array(vertices)
        if v.ndim!=2 or v.shape[1]!=3 or len(v)<24:
            raise ValueError('Select at least 24 surface vertices [N,3]')
        if side not in ('left','right'):raise ValueError('Use left or right from the wearer')
        sign=1 if side=='left' else -1
        x=sign*(v[:,0]-float(midline))
        y,z=v[:,1],v[:,2]
        if not np.isfinite(x).all() or np.median(x)<=0:
            raise ValueError('Check the side and torso midline')
        # Robust boundary and depth measurements. Quantiles assume reasonable
        # coverage across the selected surface. Set wall_z for a known base.
        bounds=np.quantile(np.stack((x,y),1),[.005,.995],axis=0)
        size=(bounds[1]-bounds[0])*.5
        cx,cy=bounds.mean(axis=0)
        backing=float(np.quantile(z,.04) if wall_z is None else wall_z)
        depth=float(np.quantile(z,.99)-backing)
        if not np.isfinite(depth) or min(*size,depth)<.001 or max(*size,depth)>.55:
            raise ValueError('Check patch dimensions, coverage and units in metres')
        uv=(np.stack((x,y),1)-[cx,cy])/size
        # Depth-weighted upper and lower volumes are artist controls. They do
        # not model measured anatomy. The position of the deepest region
        # gives a separate estimate of drop.
        zrel=np.clip((z-backing)/depth,0,1)
        pole=zrel>=np.quantile(zrel,.94)
        drop=-np.median(uv[pole,1])/.39
        def fullness(center):
            w=np.exp(-.5*((uv[:,1]-center)/.19)**2-.5*(uv[:,0]/.43)**2)
            return (w*zrel).sum()/max(1.e-12,w.sum())
        upper=(fullness(.42)-fullness(-.42))/.35
        fitted=np.array([(depth/.095-1)/.32,(size[0]/.098-1)/.17,
                         (size[1]/.113-1)/.18,drop,upper,(cx-.086)/.014])
        constrained=np.clip(fitted,-1,1)
        flags=tuple(int(k) for k in np.flatnonzero(abs(fitted)>1))
        if profile is not None:
            constrained=_array(profile)
            if constrained.shape!=(6,) or np.max(abs(constrained))>1:
                raise ValueError('Provide 6 artist controls in [-1,1]')
            flags=()
        weights=_smooth((1-np.max(abs(uv),axis=1))/.21)
        if mask is not None:
            m=_array(mask)
            if m.shape!=(len(v),) or np.min(m)<0 or np.max(m)>1:
                raise ValueError('Weights must be in [0,1] with one value per vertex')
            weights*=m
        return cls(side,constrained.astype('float32'),np.array([midline+sign*cx,cy,backing]),
                   size,uv,weights,flags)

    def inputs(self,torso,translation=None,*,softness=.54,support=.38,arm_direction=None,
               lift=None,compression=0.,pelvis=None,twist=None,contact=None):
        """Build a [T,22] 60 Hz sequence from a rigid animation.

        torso and pelvis are local-to-world rotations. translation is the
        world-space torso origin. arm_direction goes shoulder to elbow in
        world axes. lift and twist can override the bone-derived controls.
        Contact is [outward, up, forward] in mm, followed by local U and V.
        """
        r=_rotations(torso)
        n=len(r)
        x=np.zeros((n,22),'float32')
        inv=r.transpose(0,2,1)
        anchor=r@self.centre
        if translation is not None:
            p=_array(translation)
            if p.shape!=(n,3):raise ValueError('Expected [time,3] translations')
            anchor+=p
        x[2:,:3]=-np.einsum('tij,tj->ti',inv[2:],np.diff(anchor,n=2,axis=0))*FPS**2
        x[:,0]*=self.sign
        x[:,:3]=np.clip(x[:,:3],-18.,18.)
        if contact is not None:
            c=_array(contact)
            if c.shape not in ((5,),(n,5)):raise ValueError('Expected [time,5] or [5] contact')
            x[:,3:6]=np.clip(c[...,:3],-48,48)
            x[:,6:8]=np.clip(c[...,3:],-.68,.68)
        x[:,8]=np.clip(_array(softness),0,1)
        x[:,9]=np.clip(_array(support),0,1)
        x[:,10:16]=self.profile
        x[:,16:19]=inv@np.array([0.,-1.,0.])+[0,1,0]
        x[:,16]*=self.sign
        if lift is not None:
            x[:,19]=np.clip(_array(lift),0,1)
        elif arm_direction is not None:
            d=_array(arm_direction)
            if d.shape!=(n,3): raise ValueError('Expected [time,3] shoulder-to-elbow vectors')
            lengths=np.linalg.norm(d,axis=-1)
            if np.min(lengths)<1.e-7:raise ValueError('Degenerate arm direction')
            arm_local=np.einsum('tij,tj->ti',inv,d/lengths[:,None])
            x[:,19]=np.clip(.5+.5*arm_local[:,1],0,1)
        x[:,20]=np.clip(_array(compression),0,1)
        if twist is not None:
            x[:,21]=self.sign*np.clip(_array(twist),-1,1)
        elif pelvis is not None:
            pelvis=_rotations(pelvis)
            if len(pelvis)!=n:raise ValueError('Pelvis and torso lengths differ')
            rel=pelvis.transpose(0,2,1)@r
            angle=np.arctan2(rel[:,0,2],rel[:,2,2])
            x[:,21]=self.sign*np.clip(angle/np.deg2rad(55),-1,1)
        return x

    def offsets(self,field):
        """Map one or multiple 9 × 9 × 3 fields to vertex offsets in metres.

        This method can be called on frame chunks for large meshes. Use the
        result once in the torso frame before the final world transform.
        """
        f=_array(field)
        if f.shape[-3:]!=(9,9,3):raise ValueError('Expected [...,9,9,3] fields')
        values=np.pad(f,[(0,0)]*(f.ndim-3)+[(1,1),(1,1),(0,0)])
        uv=np.clip(5*self.uv+5,0,10)
        xi,yi=np.minimum(uv.astype(int),9).T
        a,b=(uv-np.stack((xi,yi),1)).T
        out=np.zeros(f.shape[:-3]+(len(self.uv),3))
        for i in (0,1):
            for j in (0,1):
                weight=(a if i else 1-a)*(b if j else 1-b)
                out+=values[...,yi+j,xi+i,:]*weight[:,None]
        out*=self.mask[:,None]*.001
        out[...,0]*=self.sign
        return out.astype('float32')


def save_profiles(path,left,right):
    """Write the JSON shape exchange file understood by the browser demo."""
    if left.side!='left' or right.side!='right':raise ValueError('Sides out of order')
    profiles={'format':'Yuzu-SoftMotion-2','left':left.profile.tolist(),'right':right.profile.tolist()}
    Path(path).write_text(json.dumps(profiles,indent=2)+'\n',encoding='utf8',newline='\n')


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('source',type=Path,help='NPZ with left and right surface points in metres')
    ap.add_argument('--out',type=Path,default=Path('yuzu-profile.json'))
    args=ap.parse_args()
    with np.load(args.source,allow_pickle=False) as data:
        patches=[Patch.fit(data[side],side) for side in ('left','right')]
    save_profiles(args.out,*patches)
    for patch in patches:
        print(patch.side,patch.profile.round(3),'clamped indices',patch.clipped)
