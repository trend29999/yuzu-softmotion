"""Export one preselected trace per shape and motion plus a parity fixture."""
import argparse
import json
from pathlib import Path

import numpy as np
import torch
from .model import SoftMotion
from .benchmark import compare,read
from .drives import CHALLENGES,FPS,PROFILES


def write(args):
    torch.set_num_threads(3)
    x,y=read(args.data,'challenge')
    net=SoftMotion.load(args.model)
    old=SoftMotion.load(args.legacy)
    if old.v2 or not net.v2:raise ValueError('Supply a v2 checkpoint and the v1.0.0 baseline')
    n=len(CHALLENGES)
    forms=list(PROFILES)[1:]
    count=n*len(forms)
    if len(x)<count:raise ValueError('Please generate the full 64 shape-pose combinations')
    predictions=compare(net,old,x[:count])
    traces={k:{} for k in forms}
    for i,k in enumerate(forms):
        for j,(motion,axis) in enumerate(zip(CHALLENGES,[2,2,0,1,0,0,1,2])):
            clip=i*n+j
            series={name:np.round(arr[clip,:,120+axis].astype(float),3).tolist()
                    for name,arr in [('net',predictions['softmotion']),('teacher',y),('v1',predictions['v1'])]}
            traces[k][motion]={'axis':'XYZ'[axis],**series}
    args.out.mkdir(exist_ok=True,parents=True)
    def save(k,d):
        (args.out/(k+'.json')).write_text(json.dumps(d,separators=(',',':'))+'\n',encoding='utf8',newline='\n')
    save('traces',traces)
    # Includes a non-neutral profile, direct contact, a changing tilt and decay.
    idx=CHALLENGES.index('release')
    samples=[0,13,20,47,59,103,124,125,127,143,178,207,239]
    def capture(i):
        return {'drives':x[i].tolist(),'fields':{str(k):predictions['softmotion'][i,k].tolist() for k in samples}}
    fixture={'fps':FPS,**capture(idx)}
    fixture['extra']=[capture(i*n+CHALLENGES.index(action)) for i,action in
                      [(1,'reach'),(2,'compress'),(3,'twist'),(4,'supine'),(5,'side'),(6,'landing'),(7,'fold')]]
    save('fixture',fixture)


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--data',type=Path,default=Path('work/data'))
    ap.add_argument('--model',type=Path,default=Path('model.safetensors'))
    ap.add_argument('--legacy',type=Path,default=Path('work/v1/model.safetensors'))
    ap.add_argument('--out',type=Path,default=Path('reports'))
    write(ap.parse_args())
