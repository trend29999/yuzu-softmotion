"""Seeded synthetic drives. The challenge motions have distinct formulas."""
import json
from pathlib import Path
import numpy as np

FPS = 60
FRAMES = 240
CHALLENGES = ("fold", "supine", "side", "reach", "compress", "twist", "landing", "release")
CHANNELS = ("ax", "ay", "az", "tx", "ty", "tz", "px", "py", "softness", "support")
CHANNELS += ("projection", "width", "height", "drop", "fullness", "spacing",
             "gx", "gy", "gz", "reach", "squeeze", "twist")
SEEDS = {"train": 4567001, "valid": 4580023, "test": 4610107, "challenge": 4812001}
PROFILES = json.loads((Path(__file__).resolve().parents[1]/'profiles.json').read_text())
HELD = np.array(list(PROFILES.values())[1:],dtype=np.float32)
EXCLUSION_RADIUS = .64


def smooth(x):
    x = np.clip(x, 0, 1)
    return x*x*(3-2*x)


def unit(rng):
    d = rng.normal(size=3)
    return d / np.linalg.norm(d)


def inputs(split, count, frames=FRAMES):
    rng = np.random.default_rng(SEEDS[split])
    data = np.zeros((count, frames, 22), dtype=np.float32)
    t = np.arange(frames) / FPS
    r = rng.uniform
    for i, batch in enumerate(data):
        # The two material descriptors can be adjusted while playing.
        batch[:,8:10] = r(0, 1, 2)
        if split == "challenge":
            # Each block of 64 crosses all 8 reserved profiles with all 8 tasks.
            batch[:,10:16] = HELD[(i//len(CHALLENGES))%len(HELD)]
            challenge(batch, CHALLENGES[i % len(CHALLENGES)], t, rng)
        else:
            batch[:,10:16] = random_shape(rng)
            if rng.random() < 0.23:
                w = smooth((t-r(0.2, 2.6))/r(0.25,1.3))
                batch[:,8:10] += w[:,None]*(r(0,1,2)-batch[0,8:10])
            if rng.random() < 0.15:
                batch[:,rng.integers(8,10)] = rng.integers(2)
            style = rng.choice(["waves","impulses","mixed","rest"],p=[.30,.21,.34,.15])
            stop = r(1.75, 4.7)
            env = smooth((t-r(-0.1,0.46))/r(0.02,0.33))*smooth((stop-t)/r(0.006,0.51))
            if style in ("waves","mixed"):
                f = r(0.55, 4.65)
                a = 2*np.pi*(f*t + r(-.44,.44)*t**2/2)
                for k in range(3):
                    phase = a*(1 if k==0 else r(0.3,2.4)) + r(0,6.28)
                    batch[:,:3] += np.outer(env*np.sin(phase), unit(rng)*r(1,14)/(1+k))
            if style in ("impulses","mixed"):
                for _ in range(rng.integers(2,10)):
                    c, length = r(0.06,stop), r(0.015,.20)
                    q = np.exp(-.5*((t-c)/length)**2)
                    batch[:,:3] += np.outer(q*env,unit(rng)*r(2,19))
            if style != 'rest' and rng.random() < .52:
                batch[:,:3] += np.outer(env,unit(rng)*r(0,8))
            if style == "rest" or rng.random() < .48:
                for start in [r(.02,.88),r(1.90,2.75)][:rng.integers(1,3)]:
                    duration = r(.21,1.17)
                    s = (t-start)/duration
                    fade = smooth(s/r(.08,.49))*smooth((1-s)/r(.01,.41))
                    idx = fade>0
                    phase = s*r(1,5)
                    p = r(-.62,.62,2) + np.outer(np.sin(phase),r(-.38,.38,2))
                    d = unit(rng)*r(8,48)
                    if rng.random() < .33:
                        d = np.array([0,0,r(-47,-6)])
                    drag = np.outer(fade,d)
                    drag += np.outer(fade*np.cos(phase),unit(rng)*r(0,19))
                    batch[idx,3:6] = drag[idx]
                    batch[idx,6:8] = p[idx]
            if rng.random()<.73:
                random_pose(batch,t,rng)
                if rng.random()<.28: batch[:,:3]=0
                if rng.random()<.28: batch[:,3:8]=0
        batch[:,:3] = np.clip(batch[:,:3],-18,18)
        batch[:,3:6] = np.clip(batch[:,3:6],-48,48)
        batch[:,6:8] = np.clip(batch[:,6:8],-.68,.68)
    return data



def random_shape(rng):
    """Withhold neighbourhoods in the Euclidean six-control space."""
    if rng.random()<.105:
        return np.zeros(6)
    while True:
        v=rng.uniform(-1.,1.,6)
        if rng.random()<.22:
            # Include corners and individual endpoints in training.
            mask=rng.random(6)<.42
            v[mask]=np.sign(v[mask])
        if np.min(np.linalg.norm(HELD-v,axis=1))>EXCLUSION_RADIUS: return v


def gravity(pitch,roll):
    """Return the change from upright gravity in g, X outward, Y up, Z forward."""
    return np.stack([-np.cos(pitch)*np.sin(roll),
                     1-np.cos(pitch)*np.cos(roll),np.sin(pitch)],axis=-1)


def random_pose(x,t,rng):
    r=rng.uniform
    start=r(-.4,.95)
    duration=r(.22,1.22)
    end=r(1.75,5.05)
    envelope=smooth((t-start)/duration)*smooth((end-t)/r(.14,1.05))
    if rng.random()<.13: envelope=np.ones_like(t)
    pitch,roll=r(-1.61,1.61,2)
    if rng.random()<.38: roll=0
    if rng.random()<.34: pitch=0
    if rng.random()<.3:
        wobble=np.sin(2*np.pi*r(.25,1.75)*t+r(-3,3))
        pitch=np.clip(pitch+wobble*r(-.44,.44),-1.68,1.68)
        roll=np.clip(roll+wobble*r(-.48,.48),-1.70,1.70)
    x[:,16:19]=gravity(pitch*envelope,roll*envelope)
    for key in range(3):
        if rng.random()<(.51,.44,.49)[key]:
            s=r(.08,1.7)
            w=smooth((t-s)/r(.08,.77))*smooth((r(s+.68,4.7)-t)/r(.09,.64))
            if rng.random()<.29:w=envelope
            if rng.random()<.25:w=w*(.53+.47*np.cos(t*r(4,12)))
            x[:,19+key]=w*(r(.17,1) if key<2 else r(-1,1))


def challenge(x,kind,t,rng):
    """Held-out motions with a pose change, a sustained hold and recovery."""
    r=rng.uniform
    sign=rng.choice([-1.,1.])
    t=t+r(-.045,.045)
    # The half-cosine schedule and action coupling are absent from training.
    def ramp(a,b):return .5-.5*np.cos(np.pi*np.clip((t-a)/(b-a),0,1))
    load=ramp(.14,.92)*(1-ramp(2.18,2.78))
    alt=ramp(.30,1.13)*(1-ramp(2.09,2.56))
    if kind=='fold':
        x[:,16:19]=gravity(r(1.13,1.53)*load,sign*.17*alt)
        x[:,19]=.38*alt
        x[:,2]=-2.5*np.sin(t*6.)*load
    elif kind=='supine':
        x[:,16:19]=gravity(-np.pi/2*load,sign*.19*alt)
        x[:,19]=r(.15,.9)*alt
    elif kind=='side':
        x[:,16:19]=gravity(r(-.22,.22)*alt,sign*np.pi/2*load)
        x[:,20]=r(.15,.45)*ramp(.9,1.3)*(1-ramp(1.89,2.32))
    elif kind=='reach':
        x[:,19]=load
        x[:,16:19]=gravity(-.17*alt,sign*.35*alt)
        x[:,21]=sign*.56*alt
    elif kind=='compress':
        x[:,20]=load
        x[:,19]=.18*alt
        x[:,3:6]=np.outer(alt,[-r(5,18),r(-6,11),-r(14,35)])
        x[:,6]=.56-.25*load
        x[:,7]=-.25*np.cos(3.*t)
    elif kind=='twist':
        x[:,21]=sign*load*np.cos(3.9*(t-.9))
        x[:,16:19]=gravity(.45*load,.35*x[:,21])
        x[:,0]=sign*5.25*np.sin(3.9*(t-.9))*load
    elif kind=='landing':
        x[:,1]=r(7,10)*ramp(.47,.56)*(1-ramp(1.05,1.10))
        for loc,amp,length in [(.42,-10,.063),(1.1,-18,.056),(1.32,4,.095)]:
            q=(t-loc)/length
            x[:,1]+=amp*np.exp(-.5*(q/np.where(q<0,.76,1.31))**2)*r(.75,1.1)
        x[:,0]=x[:,1]*sign*r(.02,.25)
        x[:,16:19]=gravity(.32*alt,sign*.21*alt)
        x[:,19]=.36*alt
    elif kind=='release':
        force=ramp(.24,.46)+.60*ramp(1.19,1.285)
        force[t>2.08]=0
        x[:,3:6]=np.outer(force,[sign*r(6,17),r(4,14),-r(8,22)])
        x[:,6:8]=r(-.48,.48,2)
        x[:,2]=3.2*np.sin(t*6.3)*smooth((2.08-t)/.5)
        x[:,16:19]=gravity(.66*load,-sign*.48*alt)
    else: raise ValueError(kind)
