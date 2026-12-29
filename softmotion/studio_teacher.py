"""Synthetic soft patch for animation. Units in metres and seconds internally.

The four planes are a foundation, two inner layers and the visible surface.
The back and four margins are clamped. This is a small nonlinear lattice,
with a linearized divergence energy on hexahedral cells. No human recordings,
meshes or medical parameters enter the solver.
"""
import numpy as np
from numba import njit, prange

FPS = 60
N = 11
DEPTH = 4
DOF = (N - 2) ** 2 * 3
STEPS = 4
H = 1.0 / (FPS * STEPS)


@njit(cache=True, fastmath=True)
def _rollout(signal, out):
    # Buffers include zero-velocity Dirichlet boundary nodes.
    p = np.zeros((DEPTH, N, N, 3))
    v = np.zeros_like(p)
    f = np.zeros_like(p)
    force_map = np.zeros((N, N))
    lateral_mask,upper_mask = np.zeros((N,N)),np.zeros((N,N))
    # Spacing and elastic response vary with the subject. The neutral form
    # reproduces the v1 patch when all twelve additional controls are zero.
    for frame in range(len(signal)):
        s = signal[frame]
        ax,ay,az,tx,ty,tz,px,py,softness,support = s[:10]
        depth,width,height,drop,full,spread = s[10:16]
        gx,gy,gz,reach,squeeze,twist = s[16:22]
        # A water volume reduces gravity relative to the
        # dry bind pose. Inertial drive includes entrained arm flow.
        water, bearing = s[22],s[23]
        ax,ay,az = ax*(1-.30*water),ay*(1-.30*water),az*(1-.30*water)
        gx,gy,gz = gx*(1-.78*water),gy*(1-.78*water),gz*(1-.78*water)
        reach,squeeze,twist = reach*(1-.45*water),squeeze*(1-.20*water),twist*(1-.50*water)
        ax,ay,az = ax+9.81*gx, ay+9.81*gy, az+9.81*gz
        wx,hy,dz0 = 1+.17*width, 1+.18*height, 1+.32*depth
        ix,iy,iz = 22./(19.6*wx),22./(22.6*hy),22./(24.*dz0)
        # A deeper, less supported patch has more compliance. Reach and
        # compression tension the outer attachment and restrict free motion.
        mass = 1+.23*depth+.095*drop+.045*height+.03*width
        stiff = (1.38-.84*softness)*(1+.36*support)*(1+.15*reach+.18*squeeze)/mass
        drag = (7.+6.*support+3.2*(1-softness))*(1-.085*depth+.10*squeeze+.07*reach)
        # The supporting forearm damps slip. Unlike water it bears on
        # the inferior rim only and resists inward, downward motion.
        drag += 10.5*water + 2.7*bearing
        inboard = max(0.,.44-.25*spread+.21*width+.15*depth)
        # An orientation-dependent load. Gravity is expressed relative to
        # the upright, already weighted rest mesh.
        lateral = .14+.085*spread-.04*width
        vertical = .09+.075*drop-.045*full
        flatten = max(0.,-gz)
        bulk = 1400.0 * stiff
        grip = min(1., np.sqrt(tx*tx + ty*ty + tz*tz) / 12.)
        for y in range(1, N - 1):
            for x in range(1, N - 1):
                ex, ey = (x - 5) * 0.2 - px, (y - 5) * 0.2 - py
                force_map[y, x] = np.exp(-(ex * ex + ey * ey) / (2 * 0.295 ** 2))

        # Distributed shoulder and arm inputs apply over different areas.
        for y in range(1,N-1):
            h = (y-5)*.2
            for x in range(1,N-1):
                u = (x-5)*.2
                lateral_mask[y,x] = np.exp(-((u-.58)**2/.30+(h-.07)**2/.66))
                upper_mask[y,x] = np.exp(-((u-.36)**2/.52+(h-.59)**2/.34))
        for _ in range(STEPS):
            for z in range(1, DEPTH):
                for y in range(1, N - 1):
                    h = (y - 5) * 0.2
                    # Graduated attachment above the centre and a lower sling
                    # whose resistance increases with the support control.
                    root = (1+.48*h+.31*h*h)*(1+(.20*drop-.15*full)*h)
                    kx,ky,kz = 455*stiff/(wx*wx),530*stiff/(hy*hy),685*stiff/(dz0**1.35)
                    tether = (31.+145.*max(0.,h+.12+.08*drop)**2
                              +138.*support*(1-.6*h)) * stiff
                    for x in range(1, N - 1):
                        u = (x - 5) * 0.2
                        outside=lateral_mask[y,x]
                        top=upper_mask[y,x]
                        arm = squeeze*outside
                        lift = reach*top
                        skew = twist*(.5+.3*h)
                        level=z/3.
                        r2 = (p[z,y,x,0]**2 + p[z,y,x,1]**2 + p[z,y,x,2]**2)
                        load_patch = bearing * level * max(0., .55-h)
                        approach = .88*p[z,y,x,1]+.475*p[z,y,x,2]
                        react = 1300.*load_patch*max(0.,-approach)
                        # Strain hardening and nonlinear viscous dissipation.
                        stretch = r2 / 0.037 ** 2
                        spring = tether + 86*stiff*stretch*stretch + level*(230*arm+120*lift)+180.*load_patch
                        loss = drag + 3.2 * stretch + 2.0 * h
                        load = (2240.0 if z == 3 else 425.0 if z == 2 else 0.) * force_map[y,x]
                        for c in range(3):
                            d, vel = p[z,y,x,c], v[z,y,x,c]
                            dx = p[z,y,x+1,c] + p[z,y,x-1,c] - 2*d
                            dy = p[z,y+1,x,c] + p[z,y-1,x,c] - 2*d
                            dz = p[z-1,y,x,c] - d
                            dv = (v[z,y,x+1,c] + v[z,y,x-1,c] + v[z,y+1,x,c]
                                  + v[z,y-1,x,c] + v[z-1,y,x,c] - 5*vel)
                            if z < DEPTH - 1:
                                dz += p[z+1,y,x,c] - d
                                dv += v[z+1,y,x,c] - vel
                            # Each side uses an outward local X axis.
                            if c == 0:
                                drive = ax + lateral*ay - (.09+.065*spread)*az
                                drive += level*(3.8*lift-21.*arm+3.4*skew+flatten*(1.75+.65*spread))
                                # Extra medial resistance past a soft travel limit.
                                drive += 650.*squeeze*inboard*max(0.,-p[z,y,x,0]-.011)*(1.-u)
                                cmd = tx
                            elif c == 1:
                                drive = ay + vertical*az + .88*react + level*(18.*lift+3.6*arm-2.6*skew*u)
                                cmd = ty
                            else:
                                drive = az + .475*react + (.08-.21*h+.065*drop-.045*full)*ay + (.14*u+.06*spread)*ax
                                drive += level*(-5.4*lift-12.2*arm+4.6*skew*u+2.1*flatten*h)
                                # Backing stiffens under sustained inward loading.
                                drive += 900.*flatten*max(0.,-p[z,y,x,2]-.014*dz0)
                                cmd = tz
                            shear = kx * dx + ky * dy + kz * dz
                            servo = load * (cmd * .001 - grip * (d + .011*vel))
                            f[z,y,x,c] = (root * shear - spring*d - loss*vel + 2.9*dv
                                          + drive + servo)
            # Negative gradient of 0.5 * bulk * sum(divergence**2).
            # Use the cell-centre average of the four edges on each axis.
            for z in range(DEPTH - 1):
                for y in range(N - 1):
                    for x in range(N - 1):
                        div = 0.0
                        for j in range(2):
                            for i in range(2):
                                div += ix*(p[z+j,y+i,x+1,0]-p[z+j,y+i,x,0])
                                div += iy*(p[z+j,y+1,x+i,1]-p[z+j,y,x+i,1])
                                div += iz*(p[z+1,y+j,x+i,2]-p[z,y+j,x+i,2])
                        pressure = bulk * div / 16.0
                        for j in range(2):
                            for i in range(2):
                                f[z+j,y+i,x,0] += ix*pressure
                                f[z+j,y+i,x+1,0] -= ix*pressure
                                f[z+j,y,x+i,1] += iy*pressure
                                f[z+j,y+1,x+i,1] -= iy*pressure
                                f[z,y+j,x+i,2] += iz*pressure
                                f[z+1,y+j,x+i,2] -= iz*pressure
            for z in range(1, DEPTH):
                for y in range(1, N - 1):
                    for x in range(1, N - 1):
                        for c in range(3):
                            v[z,y,x,c] += H*f[z,y,x,c]
                            p[z,y,x,c] += H*v[z,y,x,c]
        for y in range(1, N-1):
            for x in range(1, N-1):
                for c in range(3):
                    out[frame, ((y-1)*(N-2)+x-1)*3+c] = 1000*p[DEPTH-1,y,x,c]


@njit(parallel=True, cache=True)
def _batch(signals):
    """[clip, time, 24] -> [clip, time, 243] surface displacements in mm."""
    out = np.empty((len(signals), signals.shape[1], DOF), dtype=np.float32)
    for i in prange(len(signals)):
        _rollout(signals[i], out[i])
    return out

def simulate(signals):
    """Simulate a batch with 24, 22 or 10 controls."""
    x=np.asarray(signals,dtype=np.float32)
    if x.ndim!=3 or x.shape[2] not in (10,22,24) or not np.isfinite(x).all():
        raise ValueError('Expected finite [batch,time,10,22 or 24] controls')
    if x.shape[2]!=24:
        x=np.pad(x,((0,0),(0,0),(0,24-x.shape[2])))
    return _batch(np.ascontiguousarray(x))
