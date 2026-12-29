"""Train the patch regressor without consulting test or challenge clips."""
import argparse
import json
import math
from pathlib import Path
import time

import numpy as np
import torch
from .model import SoftMotion, features, SCALE


def train(args):
    torch.set_num_threads(4)
    torch.manual_seed(args.seed)
    torch.backends.cuda.matmul.allow_tf32 = False
    torch.backends.cudnn.allow_tf32 = True
    args.out.mkdir(parents=True,exist_ok=True)
    device = torch.device(args.device)
    net=SoftMotion(args.width,args.modes).to(device)
    if args.start:
        net=SoftMotion.load(args.start,device).train()
        if not net.v2 or not net.local_gates or len(net.blocks)!=9 or net.input.out_channels!=args.width:
            raise ValueError('Provide a nine-block v2 model with matching width and modes')
    basis=np.load(args.data/'basis.npy')[:,:args.modes].T.copy()
    if args.start and not np.allclose(basis,net.basis.cpu().numpy()):
        raise ValueError('Mismatched basis')
    net.basis.copy_(torch.from_numpy(basis))
    def prepare(split):
        x=np.load(args.data / (split+'-x.npy'),mmap_mode='r')
        y=np.load(args.data / (split+'-y.npy'),mmap_mode='r')
        if x.shape[-1]!=22: raise ValueError('Please regenerate training data with the v2 generator')
        n,t=x.shape[:2]
        drive=torch.empty(n,60,t,device=device)
        cond=torch.empty(n,32,t,device=device)
        code=torch.empty(n,t,args.modes,device=device)
        for i in range(0,len(y),128):
            raw=torch.tensor(x[i:i+128],device=device)
            drive[i:i+128],cond[i:i+128]=features(raw)
            target=torch.tensor(y[i:i+128],device=device)
            code[i:i+128]=target @ net.basis.T / SCALE
        return drive,cond,code
    train_x,train_c,train_y=prepare('train')
    vx,vc,vy=prepare('valid')
    optimizer = torch.optim.AdamW(net.parameters(),lr=args.lr,weight_decay=.002,
                                  fused=device.type=='cuda')
    warm = min(400,max(1,args.steps//12))
    def factor(s):
        if s<warm: return .12+.88*s/warm
        return .04+.96*.5*(1+math.cos(math.pi*(s-warm)/(args.steps-warm)))
    schedule=torch.optim.lr_scheduler.LambdaLR(optimizer,factor)
    total=sum(p.numel() for p in net.parameters())
    best=float('inf')
    log={'seed':args.seed,'steps':args.steps,'batch':args.batch,'width':args.width,
         'modes':args.modes,'lr':args.lr,'parameters':total,'pytorch':str(torch.__version__),
         'device':torch.cuda.get_device_name() if device.type=='cuda' else 'cpu',
         'validation':[]}
    print('Training',total,'parameters on',log['device'],flush=True)
    started=time.perf_counter()
    for step in range(1,args.steps+1):
        idx=torch.randint(len(train_x),(args.batch,),device=device)
        pred=net.codes(train_x[idx],train_c[idx])
        err=pred-train_y[idx]
        # Robust field and velocity penalties, plus an L2 tail for large peaks.
        residual = err.square().sum(-1)
        diff=err.diff(dim=1).square().sum(-1)
        loss=(residual+1.e-5).sqrt().mean()+.60*(diff+3.e-6).sqrt().mean()+.27*residual.mean()
        optimizer.zero_grad(set_to_none=True)
        loss.backward()
        torch.nn.utils.clip_grad_norm_(net.parameters(),1.)
        optimizer.step()
        schedule.step()
        if step==1 or step%args.interval==0 or step==args.steps:
            with torch.inference_mode():
                val=torch.cat([net.codes(vx[i:i+64],vc[i:i+64]) for i in range(0,len(vx),64)])
                delta=(val-vy)*SCALE
                rmse=float(delta.square().sum(-1).mean().sqrt()/9)
                drms=float(delta.diff(dim=1).square().sum(-1).mean().sqrt()/9)
            if not math.isfinite(rmse): raise RuntimeError('Diverged')
            if rmse<best:
                best=rmse
                log['best_step']=step
                net.save(args.out/'model.safetensors')
            record={'step':step,'val_projected_mm':round(rmse,6),'velocity_mm_per_frame':round(drms,6),
                    'wall_s':round(time.perf_counter()-started,2)}
            log['validation'].append(record)
            (args.out/'training.json').write_text(json.dumps(log,indent=2)+'\n')
            print(json.dumps(record),flush=True)
    print('Best validation at',log['best_step'],best,flush=True)


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--data',type=Path,default=Path('work/data'))
    ap.add_argument('--out',type=Path,default=Path('work/run'))
    ap.add_argument('--device',default='cuda' if torch.cuda.is_available() else 'cpu')
    ap.add_argument('--steps',type=int,default=42000)
    ap.add_argument('--batch',type=int,default=64)
    ap.add_argument('--interval',type=int,default=300)
    ap.add_argument('--width',type=int,default=64)
    ap.add_argument('--modes',type=int,default=64)
    ap.add_argument('--seed',type=int,default=230)
    ap.add_argument('--lr',type=float,default=.00136)
    ap.add_argument('--start',type=Path)
    train(ap.parse_args())
