"""A causal, zero-preserving temporal convolution model for one local patch."""
from pathlib import Path

import torch
from torch import nn
from torch.nn import functional as F
from safetensors.torch import load_file, save_file

DILATIONS = (1, 2, 4, 8, 16, 32, 4, 2, 1)
HISTORY = 1 + 2 * sum(DILATIONS)
SCALE = 55.0


def controls(raw):
    """Limit controls to the domain of the synthetic generator."""
    if raw.ndim!=3 or raw.shape[-1] not in (10,22) or raw.shape[1]<1:
        raise ValueError('Expected a non-empty [batch, time, 10 or 22] tensor')
    if not torch.isfinite(raw).all(): raise ValueError('Nonfinite input')
    if raw.shape[-1]==10:raw=F.pad(raw,(0,12))
    return torch.cat((raw[...,:3].clamp(-18,18),raw[...,3:6].clamp(-48,48),
                      raw[...,6:8].clamp(-.68,.68),raw[...,8:10].clamp(0,1),
                      raw[...,10:17].clamp(-1,1),raw[...,17:18].clamp(0,2),
                      raw[...,18:19].clamp(-1,1),raw[...,19:21].clamp(0,1),
                      raw[...,21:22].clamp(-1,1)),-1)


def features(raw, local_gates=True, v2=True):
    """Convert pre-bounded controls to drive and material features."""
    if raw.shape[-1]==10:raw=F.pad(raw,(0,12))
    a=raw[...,:3]+9.81*raw[...,16:19]
    accel,touch=(a if v2 else a.clamp(-18,18))/10.,raw[...,3:6]/32.
    c = torch.arange(4, device=raw.device, dtype=raw.dtype)*.4-.6
    weights = torch.exp(-.5*((raw[...,6:8,None]-c)/.295).square())
    mask = weights[...,1,:,None]*weights[...,0,None,:]
    local = (mask.flatten(-2)[...,None]*touch[...,None,:]).flatten(-2)
    grip = (torch.linalg.vector_norm(raw[...,3:6],dim=-1,keepdim=True)/12).clamp(0,1)
    drive = torch.cat([accel,touch,local],-1)
    gate = torch.cat([2*raw[...,8:10]-1,grip],-1)
    if local_gates:
        gate = torch.cat([gate,grip*mask.flatten(-2)],-1)
    if v2:
        # A dimensionless estimate of the vertical response frequency.
        # Only affine combinations of drives can excite an initially quiet patch.
        soft,support,depth,width,height,drop=raw[...,8:14].unbind(-1)
        reach,squeeze=raw[...,19:21].unbind(-1)
        m=1+.23*depth+.095*drop+.045*height+.03*width
        k=(1.38-.84*soft)*(1+.36*support)*(1+.15*reach+.18*squeeze)
        response=(k/(m*(1+.32*depth).pow(1.35))).sqrt()-1
        drive=torch.cat([drive,raw[...,16:22]],-1)
        gate=torch.cat([gate,raw[...,10:22],response[...,None]],-1)
    return drive.transpose(1,2).contiguous(),gate.transpose(1,2).contiguous()


class Block(nn.Module):
    def __init__(self,width,dilation,gate_size):
        super().__init__()
        self.dilation = dilation
        self.fir = nn.Conv1d(width,width,3,dilation=dilation,bias=False)
        self.gate = nn.Conv1d(gate_size,width,1)
        self.mix = nn.Conv1d(width,width,1,bias=False)
        nn.init.normal_(self.gate.weight, std=.11)
        nn.init.zeros_(self.gate.bias)

    def forward(self,x,control):
        z = self.fir(F.pad(x,(2*self.dilation,0)))
        return x+self.mix(torch.tanh(z*(1+self.gate(control))))


class SoftMotion(nn.Module):
    """Inputs in torso-local coordinates, outputs in millimetres.

    X points outwards (mirror it for the other side). Y is up and Z is
    forward. Each example can be a different side or a different character.
    """
    def __init__(self,width=64,modes=64,local_gates=True,depth=9,v2=True):
        super().__init__()
        self.local_gates = local_gates
        self.v2=v2
        self.input = nn.Conv1d(60 if v2 else 54,width,1,bias=False)
        size=(19 if local_gates else 3)+(13 if v2 else 0)
        self.blocks = nn.ModuleList(Block(width,d,size) for d in DILATIONS[:depth])
        self.output = nn.Conv1d(width,modes,1,bias=False)
        self.register_buffer('basis',torch.zeros((modes,243)))

    def codes(self,drive,control):
        x = self.input(drive)
        for block in self.blocks:
            x = block(x,control)
        return self.output(x).transpose(1,2)

    def forward(self,raw):
        raw=controls(raw.to(dtype=self.basis.dtype))
        coeff = self.codes(*features(raw,self.local_gates,self.v2))
        return (coeff @ self.basis * SCALE).reshape(*raw.shape[:2],9,9,3)

    def save(self,path):
        state={k:t.detach().float().cpu().contiguous() for k,t in self.state_dict().items()}
        save_file(state,str(path),metadata={'format':'pt','architecture':'Yuzu-SoftMotion-2' if self.v2 else 'Yuzu-SoftMotion-1','fps':'60'})

    @classmethod
    def load(cls,path='model.safetensors',device='cpu'):
        state = load_file(str(Path(path)))
        net=cls(state['input.weight'].shape[0],state['basis'].shape[0],
                state['blocks.0.gate.weight'].shape[1] in (19,32),
                9 if 'blocks.8.fir.weight' in state else 6,state['input.weight'].shape[1]==60)
        net.load_state_dict(state,strict=True)
        return net.to(device).eval()
