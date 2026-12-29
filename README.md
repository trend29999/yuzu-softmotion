# Yuzu SoftMotion 2.1 for Goddess Collection

**[Try the 3D motion lab](https://trend29999.github.io/yuzu-softmotion/?motion=run&load=hybrid&view=map)** · **[Photograph Mercury Yuzu](https://uncensorcloud.com/mercury-yuzu/?lang=en&utm_source=github&utm_medium=readme&utm_campaign=softmotion_21#pose=run)** · [Get the weights](studio/yuzu-softmotion-studio.safetensors) · [中文](README.zh.md) · [日本語](README.ja.md)

Yuzu SoftMotion is the real-time secondary motion model behind **[Goddess Collection](https://uncensorcloud.com/goddess-collection/?utm_source=github&utm_medium=readme&utm_campaign=softmotion_21)**, the browser-based 3D portrait studio featuring Mercury Yuzu. It predicts how soft tissue moves as a character runs, turns or comes to rest. It takes 24 controls per side and returns a 9 × 9 field of 3D displacements every 1/60 of a second.

[![Yuzu SoftMotion 2.1 in the browser, with an interactive motion map and a three-second displacement trace](assets/preview.png)](https://trend29999.github.io/yuzu-softmotion/?motion=run&load=hybrid&view=map)

**Pause a stride. Change the load. Keep the camera still.** Switch from [on land](https://trend29999.github.io/yuzu-softmotion/?motion=run&view=map) to **Immersed**, **Forearm support** or **Adaptive blend**. The lab replays the recent input history, so you can compare the same moment. Try [a jump](https://trend29999.github.io/yuzu-softmotion/?motion=jump&load=bearing) or [an asymmetric reach](https://trend29999.github.io/yuzu-softmotion/?shape=uneven&pose=reach&view=grid).

## The runway is hers. The camera is yours.

In **Goddess Collection**, you direct the shot. Freeze Mercury Yuzu at takeoff, drag the camera down to runway level and turn a single step into a portrait. Or open **Poses**, choose **Runway walk** and catch the turn at the end of the walk.

| Try it in the studio | What to look for |
| --- | --- |
| [Run in 3D](https://uncensorcloud.com/mercury-yuzu/?lang=en&utm_source=github&utm_medium=readme&utm_campaign=softmotion_21#pose=run) | Pause at landing, push-off or midair. Compare the way the body settles with Adaptive spring blend on and off. |
| [Freeze a spinning fall](https://uncensorcloud.com/mercury-yuzu/?lang=en&utm_source=github&utm_medium=readme&utm_campaign=softmotion_21#pose=fallSpin) | Stop at **Off balance**, orbit to a side view and follow the forearms into the landing. |
| [Frame a portrait](https://uncensorcloud.com/goddess-collection/?utm_source=github&utm_medium=readme&utm_campaign=softmotion_21#studio) | Pose by hand, choose an expression, adjust lighting, set focus and save an HD image. |

The [published collection](https://uncensorcloud.com/goddess-collection/) lists **26 outfits, 68 poses and 11 scenes** as of 29 December 2026. Basic exploration and outfit previews are free. Wardrobe editing requires an active Plus or Pro subscription or a permanent wardrobe unlock.

[**Meet Mercury Yuzu**](docs/goddess-collection.md) · [Studio updates](https://uncensorcloud.com/goddess-collection/updates/) · [Which character direction comes next?](docs/roadmap.md)

## What ships in 2.1?

- **The studio checkpoint.** 768,016 bytes, 175,552 trainable parameters, independent left and right histories, six shape controls, immersion and forearm loading. [Weights and domain](studio/) · [Model card](docs/technical.md)
- **Two runtimes.** Dependency-free JavaScript for streaming inference and PyTorch for batched clips. A JavaScript stream can initialize a sustained pose in one evaluation. [JavaScript](web/softmotion.js) · [Python](softmotion/studio.py)
- **An adaptive spring example.** Compare a learned field with a transient spring correction and paired contact and garment constraints. The portable [Three.js implementation](web/hybrid.js) uses a generic clothed dress form. The production character, wardrobe, pose library and rig-specific collision system stay in the [studio](https://uncensorcloud.com/goddess-collection/updates/?update=athena-softmotion).
- **An inspectable benchmark.** Rebuild the synthetic reference, examine all 64 motion and shape combinations, or test the controllers on [your own mesh](RIG.md).

## How accurate is the prediction?

The metric is 3D displacement RMSE in millimetres against a synthetic lattice, across all frames and 81 points on one patch. Lower is better. These results cover raw networks, before the spring, clothing and contact passes.

| Test | Clips | 2.0 | 2.1 |
| --- | ---: | ---: | ---: |
| Eight shapes × eight motions × 16 clips | 1,024 | 0.292 | **0.277** |
| Matched inputs on land | 128 | 0.583 | **0.583** |
| Same inputs with immersion | 128 | 7.169 | **0.495** |
| Same inputs with forearm support | 128 | 4.111 | **1.980** |

The two versions almost tie on the matched land motions. The biggest difference appears when water or a supporting arm changes the load. Version 2.0 has no channels for these conditions and sees only the first 22 inputs. Version 2.1 improves 51 of 64 cells on the first test. Results describe simulator agreement. Real human tissue accuracy is unknown.

[Full results](reports/studio-benchmark.json) · [Test design and limits](docs/technical.md) · [Rebuild the table](tools/studio_benchmark.py)

## Run it locally

Use Node.js 24 from the repository root. The demo loads its model, fonts and mesh locally.

```sh
git clone https://github.com/trend29999/yuzu-softmotion.git
cd yuzu-softmotion
npm ci
npm run example
npm test
npm run build
python -m http.server 8080 --bind 127.0.0.1 --directory work/site
```

Open [the lab](http://127.0.0.1:8080/). For PyTorch, install `requirements-inference.txt` in a Python 3.12 environment.

```python
import torch
from softmotion.studio import Studio

model = Studio.load()
frames = torch.zeros(2, 240, 24)
frames[:, :, 8:10] = torch.tensor([0.5, 0.4])  # softness and garment support
frames[:, 56:64, 1] = -10.0                    # same vertical impulse
frames[1, :, 22] = 1.0                         # second patch immersed
with torch.inference_mode():
    xyz_mm = model(frames)
print(xyz_mm.shape)  # [2, 240, 9, 9, 3]
```

For a reproducible benchmark use `python -m pip install -r requirements.txt`, then `python -m tools.studio_benchmark`. The historical training and rig datasets for the 2.1 fine-tune are excluded. The [2.0 checkpoint](model.safetensors), its [training pipeline](docs/v2.md) and [Hugging Face release](https://huggingface.co/trend2003/yuzu-softmotion) remain available for comparison.

## Project information

[How to cite this release](CITATION.cff) · [Release notes](CHANGELOG.md) · [Research data on character interest](reports/character-interest.md) · [Suggest a portrait study](https://github.com/trend29999/yuzu-softmotion/issues/new?template=character-study.yml)

The original code and weights have no separate reuse license. [Third-party notices](THIRD_PARTY.txt) cover bundled components. No studio character files are included.
