"""Evaluate field accuracy and shape sensitivity against the synthetic reference."""
import argparse
import json
from pathlib import Path

import numpy as np
import torch
from .drives import CHALLENGES, PROFILES, FPS
from .model import SoftMotion, HISTORY


def read(data,split):
    return tuple(np.load(data/f'{split}-{a}.npy',mmap_mode='c') for a in ('x','y'))


def predict(model,x):
    with torch.inference_mode():
        device=model.basis.device
        out=np.empty((*x.shape[:2],243),dtype='float32')
        for i in range(0,len(x),24):
            batch=torch.from_numpy(x[i:i+24]).to(device)
            out[i:i+24]=model(batch).cpu().numpy().reshape(len(batch),batch.shape[1],243)
    if not np.isfinite(out).all():raise ValueError('Nonfinite prediction')
    return out


def stats(ref,pred):
    # RMS norm of the three-component error, not the per-coordinate RMS.
    diff=pred-ref
    d=np.linalg.norm(diff.reshape(-1,3),axis=-1)
    q95,q99=np.quantile(d,[.95,.99])
    return dict(rms_mm=float(np.sqrt(np.mean(d*d,dtype=np.float64))),
                mean_mm=float(np.mean(d,dtype=np.float64)),
                p95_mm=float(q95),p99_mm=float(q99),max_mm=float(d.max()),
                velocity_rmse_mm_frame=float(np.sqrt(3*np.mean(np.diff(diff,axis=1)**2,dtype=np.float64))))


def compare(model,legacy,x):
    fields={'softmotion':predict(model,x)}
    blind=x.copy()
    blind[:,:,10:16]=0
    fields['neutral_shape']=predict(model,blind)
    if legacy is not None:
        # v1 receives the same apparent acceleration including orientation
        # effects. It has no separate arm, twist or morphology inputs.
        fields['v1']=predict(legacy,x)
    return fields


def describe(y,fields,ix):
    ref=y[ix]
    out=dict(clips=len(ref),frames_per_clip=ref.shape[1],
             motion_rms_mm=float(np.sqrt(3*np.mean(ref*ref,dtype=np.float64))))
    out.update({k:stats(ref,p[ix]) for k,p in fields.items()})
    return out


def evaluate(args):
    torch.set_num_threads(4)
    model=SoftMotion.load(args.model,args.device)
    if not model.v2:raise ValueError('Expected a v2 checkpoint')
    legacy=None
    if args.legacy and not args.validation_only:
        legacy=SoftMotion.load(args.legacy,args.device)
        if legacy.v2:raise ValueError('Provide the v1.0.0 revision as --legacy')
    if args.original_data:
        if legacy is None:raise ValueError('Provide --legacy with the original test data')
        x,y=read(args.original_data,'test')
        if x.shape[-1]!=10:raise ValueError('Use the original v1 ten-channel test split')
        fields={'softmotion':predict(model,x),'v1':predict(legacy,x)}
        original=describe(y,fields,slice(None))
        args.out.parent.mkdir(exist_ok=True,parents=True)
        args.out.write_text(json.dumps(original,indent=2)+'\n',encoding='utf8',newline='\n')
        return
    report={'model_bytes':args.model.stat().st_size,
            'learned_parameters':sum(p.numel() for p in model.parameters()),
            'basis_floats':model.basis.numel(),'fps':FPS,'history_frames':HISTORY,
            'metrics':{}}
    for split in (['valid'] if args.validation_only else ['test','challenge']):
        x,y=read(args.data,split)
        fields=compare(model,legacy,x)
        groups={split:slice(None)}
        if split=='challenge':
            n=len(CHALLENGES)
            groups.update({s:slice(i,None,n) for i,s in enumerate(CHALLENGES)})
            forms=list(PROFILES)[1:]
            which=np.arange(len(x))//n%len(forms)
            groups.update({'shape_'+k:which==i for i,k in enumerate(forms)})
            report['pairs']={}
            for i,k in enumerate(forms):
                for j,m in enumerate(CHALLENGES):
                    mask=(which==i)&(np.arange(len(x))%n==j)
                    if not mask.any(): continue
                    row=describe(y,fields,mask)
                    report['pairs'][k+'/'+m]={'clips':row['clips'],
                        **{method:row[method]['rms_mm'] for method in fields}}
        else:
            contact=np.max(abs(x[:,:,3:6]),axis=(1,2))>0
            pose=np.max(abs(x[:,:,16:]),axis=(1,2))>0
            inertial=np.max(abs(x[:,:,:3]),axis=(1,2))>0
            neutral=np.max(abs(x[:,:,10:16]),axis=(1,2))==0
            groups.update({'motion_only':~pose&~contact&inertial,
                           'contact_only':~pose&contact&~inertial,
                           'pose_only':pose&~contact&~inertial,
                           'mixed':pose&contact&inertial,
                           'neutral_profile':neutral,'varied_profiles':~neutral})
        for key,ix in groups.items():
            if not len(y[ix]):continue
            row=describe(y,fields,ix)
            if split=='challenge':
                row['last_max_prediction_mm']=float(np.linalg.norm(
                    fields['softmotion'][ix,-1].reshape(-1,3),axis=1).max())
                row['last_max_reference_mm']=float(np.linalg.norm(
                    y[ix,-1].reshape(-1,3),axis=1).max())
            report['metrics'][key]=row
            print(key,row['clips'],{k:round(row[k]['rms_mm'],4) for k in fields},flush=True)
        del fields,x,y
    args.out.parent.mkdir(exist_ok=True,parents=True)
    args.out.write_text(json.dumps(report,indent=2)+'\n',encoding='utf8',newline='\n')


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--data',type=Path,default=Path('work/data'))
    p.add_argument('--model',type=Path,default=Path('model.safetensors'))
    p.add_argument('--legacy',type=Path)
    p.add_argument('--original-data',type=Path,help='Only run the separate original v1 test split')
    p.add_argument('--out',type=Path,default=Path('work/metrics.json'))
    p.add_argument('--device',default='cpu')
    p.add_argument('--validation-only',action='store_true')
    evaluate(p.parse_args())
