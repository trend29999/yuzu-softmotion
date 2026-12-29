"""Recompute the public 2.1 comparison, including the interactive 8 x 8 table."""
from hashlib import sha256
from pathlib import Path
import json

import numpy as np
import torch

from softmotion.drives import inputs, PROFILES, CHALLENGES, SEEDS
from softmotion.model import SoftMotion
from softmotion.studio import CHECKPOINT, Studio
from softmotion.studio_teacher import simulate


def evaluate(frames, models, reference):
    batch = torch.from_numpy(frames)
    scores, predictions = {}, {}
    for label, model in models.items():
        x = batch[..., :22] if label == "v2" else batch
        prediction = torch.cat([model(part) for part in x.split(32)]).reshape(len(x), -1, 81, 3)
        diff = prediction - reference
        scores[label] = diff.square().sum(-1).mean((1, 2)).numpy()
        predictions[label] = prediction
    return scores, predictions


def summary(scores, mask=slice(None)):
    def rms(a):
        return round(float(np.sqrt(np.mean(a[mask], dtype=np.float64))), 6)
    return {key: rms(a) for key, a in scores.items()}


def extras():
    # Paired conditions use exactly the same motion window and profile.
    data = np.pad(inputs("test", 128), ((0, 0), (0, 0), (0, 2)))
    t = np.arange(240) / 60
    for regime in ("dry", "immersion", "bearing"):
        x = data.copy()
        if regime == "immersion":
            x[:, :, 22] = .65 + .35*np.cos(t*2)
        elif regime == "bearing":
            x[:, :, 23] = np.clip(np.minimum(t-.5, 3.5-t)*2, 0, 1)
        yield regime, x


@torch.inference_mode()
def main():
    torch.set_num_threads(4)
    models = {"v2": SoftMotion.load(), "v2.1": Studio.load()}
    report = {
        "metric": "3D vector RMSE in mm over clips, frames and all 81 sites vs synthetic teacher",
        "frames_per_clip": 240, "sample_rate_hz": 60,
        "checkpoint_sha256": sha256(CHECKPOINT.read_bytes()).hexdigest(),
        "parameters": sum(p.numel() for p in models["v2.1"].parameters()),
        "challenge_seed": SEEDS["challenge"], "paired_seed": SEEDS["test"],
        "paired": {}, "pairs": {}
    }
    traces = {}
    out = Path("reports")
    for name, x in extras():
        ref = torch.from_numpy(simulate(x)).reshape(len(x), -1, 81, 3)
        scores, output = evaluate(x, models, ref)
        report["paired"][name] = {"clips": len(x), **summary(scores)}
        if name == "immersion":
            # A short, synthetic trace for testing JS / PyTorch agreement.
            sample = x[0].copy()
            sample[:, 23] = np.linspace(0, 1, len(sample))
            sample[:, 10], sample[:, 15] = 1.48, -1.57
            y = models["v2.1"](torch.from_numpy(sample[None])).reshape(len(sample), -1)
            fixture = {"inputs": sample.tolist(), "fields": {
                i: y[i].tolist() for i in (0, 17, 63, 100, 139, 140, 141, 175, 239)}}
            (out / "studio-fixture.json").write_text(json.dumps(fixture, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    x = np.pad(inputs("challenge", 1024), ((0, 0), (0, 0), (0, 2)))
    ref = torch.from_numpy(simulate(x)).reshape(len(x), -1, 81, 3)
    scores, output = evaluate(x, models, ref)
    report["challenge"] = {"clips": len(x), **summary(scores)}
    for i, profile in enumerate(list(PROFILES)[1:]):
        traces[profile] = {}
        for j, condition in enumerate(CHALLENGES):
            k = 8*i+j
            report["pairs"][profile + "/" + condition] = summary(scores, slice(k, None, 64))
            centre = ref[k, :, 40, :]
            axis = int(centre.abs().amax(0).argmax())
            series = {"teacher": ref, **output}
            traces[profile][condition] = {
                "axis": "XYZ"[axis],
                **{label: [round(float(v), 4) for v in value[k, :, 40, axis]]
                   for label, value in series.items()}
            }
    (out / "studio-benchmark.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n")
    (out / "studio-traces.json").write_text(json.dumps(traces, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(report["challenge"], report["paired"])


if __name__ == "__main__":
    main()
