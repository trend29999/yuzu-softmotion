"""PyTorch inference for the 24-channel Yuzu SoftMotion 2.1 checkpoint."""
import json
from pathlib import Path

import torch
from torch import nn
from safetensors import safe_open
from safetensors.torch import save_file

from .model import SoftMotion, SCALE, features as encode

DIRECTORY = Path(__file__).resolve().parents[1] / "studio"
DOMAIN = json.loads((DIRECTORY / "studio-domain.json").read_text())
CHECKPOINT = DIRECTORY / "yuzu-softmotion-studio.safetensors"
NAME = "Yuzu-SoftMotion-Studio-2.1"


def features(x):
    if x.ndim != 3 or x.shape[-1] != 24 or min(x.shape[:2]) < 1:
        raise ValueError("Expected a nonempty [batch, time, 24] tensor")
    if not torch.isfinite(x).all():
        raise ValueError("Nonfinite input")
    lo = [-18]*3 + [-48]*3 + [-.68]*2 + [0, 0] + DOMAIN["low"] + [-1, 0, -1, 0, 0, -1, 0, 0]
    hi = [18]*3 + [48]*3 + [.68]*2 + [1, 1] + DOMAIN["high"] + [1, 2, 1, 1, 1, 1, 1, 1]
    raw = x.clamp(min=x.new_tensor(lo), max=x.new_tensor(hi))
    water, bearing = raw[..., 22:23], raw[..., 23:24]
    clean = torch.cat((
        raw[..., :3] * (1 - .30*water), raw[..., 3:16],
        raw[..., 16:19] * (1 - .78*water), raw[..., 19:20] * (1 - .45*water),
        raw[..., 20:21] * (1 - .20*water), raw[..., 21:22] * (1 - .50*water)
    ), dim=-1)
    drive, gate = encode(clean)
    return drive, torch.cat((gate, water.transpose(1, 2), bearing.transpose(1, 2)), dim=1)


class Studio(SoftMotion):
    """One batch element per patch. Keep the 60 Hz time axis in chronological order."""
    def __init__(self):
        super().__init__()
        for block in self.blocks:
            block.gate = nn.Conv1d(34, 64, 1)

    @classmethod
    def load(cls, path=CHECKPOINT, device="cpu"):
        with safe_open(str(path), framework="pt", device="cpu") as data:
            meta = data.metadata() or {}
            if (meta.get("architecture") != NAME or meta.get("fps") != "60"
                    or json.loads(meta.get("domain", "null")) != DOMAIN):
                raise ValueError("Expected the Studio 2.1 checkpoint and matching domain")
            state = {key: data.get_tensor(key) for key in data.keys()}
        net = cls()
        if any(v.dtype != torch.float32 or not torch.isfinite(v).all() for v in state.values()):
            raise ValueError("Expected finite float32 weights")
        net.load_state_dict(state, strict=True)
        return net.to(device).eval()

    def save(self, path):
        state = {k: v.detach().float().cpu().contiguous() for k, v in self.state_dict().items()}
        save_file(state, str(path), metadata={"format": "pt", "architecture": NAME, "fps": "60",
                                             "domain": json.dumps(DOMAIN, separators=(",", ":"))})

    def forward(self, x):
        coefficients = self.codes(*features(x.to(dtype=self.basis.dtype)))
        return (coefficients @ self.basis * SCALE).reshape(*x.shape[:2], 9, 9, 3)
