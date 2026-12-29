# How Yuzu SoftMotion 2.1 works

[Run the lab](https://trend29999.github.io/yuzu-softmotion/?load=hybrid&view=map) · [2.1 checkpoint](../studio/) · [Try a character](https://uncensorcloud.com/mercury-yuzu/?lang=en&utm_source=github&utm_medium=technical&utm_campaign=softmotion_21#pose=run) · [Integration](../RIG.md)

## What does the model predict?

Given a short history of motion and load in the torso frame, the network predicts displacement from the fitted rest surface. One stream represents one side. The network emits a 9 × 9 grid of XYZ vectors in millimetres. Every site can move independently of the opposite side. A rig may sample the field directly or pool it to drive a bone.

The checkpoint is the one used by the Mercury Yuzu studio for [Goddess Collection](https://uncensorcloud.com/goddess-collection/updates/?update=athena-softmotion). This repository supplies an independent dress form and a portable example of the blend. The production studio also has a character-specific mesh fitter, pose rules, contact samples, garment seams and animation assets.

| Property | Studio 2.1 |
| --- | --- |
| Network | Causal temporal convolution with 9 gated residual blocks, 64 hidden channels, 64 spatial modes |
| Dilation sequence | 1, 2, 4, 8, 16, 32, 4, 2, 1 |
| History | 141 frames including the current frame at 60 Hz |
| Tensor shapes | `[batch, time, 24]` to `[batch, time, 9, 9, 3]` |
| Checkpoint | 175,552 trainable parameters and 15,552 fixed basis values. 768,016 bytes in float32 Safetensors including the header |
| File digest | `3437352b28b883e76f90f2eac352cc884514c593ee050ac716cc94ddc86172ee` |

The [machine-readable contract](../studio/config.json) describes 2.1. The root `config.json` and `model.safetensors` are the matched 2.0 baseline. Keep the two versions separate.

## How do I connect a 3D rig?

Use a fixed 1/60 second simulation step. For each side, express acceleration and contact in its own local frame. X points outward, Y up and Z forward. Mirror lateral values and signed twist on the opposite side. Supply gravity separately. Interpolate between fixed simulation samples when drawing at another refresh rate.

| Index | Control | Range |
| --- | --- | --- |
| 0–2 | Inertial acceleration opposite to the anchor | ±18 m/s² |
| 3–5 | Target displacement at one contact point | ±48 mm |
| 6–7 | Local contact centre U and V | ±0.68 |
| 8–9 | Softness and garment support | 0 to 1 |
| 10–15 | Projection, width, height, drop, upper fullness, spacing | [Six bounds per profile](../studio/studio-domain.json) |
| 16–18 | Change from upright gravity in local g units | X and Z ±1, Y 0 to 2 |
| 19–20 | Shoulder lift and inward compression | 0 to 1 |
| 21 | Axial twist divided by 55 degrees | −1 to 1 |
| 22 | Immersion, which reduces gravity response and changes damping | 0 to 1 |
| 23 | Load from a supporting forearm along the lower edge | 0 to 1 |

Use one stream per patch. The example below runs in a browser module with the repository root served over HTTP. The [Node example](../tools/run.mjs) reads the same files from disk.

```js
import {SoftMotion, STUDIO_REST, sample} from './web/softmotion.js'

const response = await fetch('./studio/studio-domain.json')
if (!response.ok) throw Error('Missing studio domain')
const model = await SoftMotion.load(
  './studio/yuzu-softmotion-studio.safetensors', await response.json()
)
const left = model.stream()
const x = Float32Array.from(STUDIO_REST)
x[19] = 0.7
left.equilibrium(x, true)
x[1] = -12
const field = left.step(x)
console.log(sample(field, 0, 0)) // centre XYZ, mm
```

`equilibrium(frame)` evaluates a static pose with zero inertial acceleration. It leaves the time and ring buffers intact. Set the second argument to `true` to seed all the history taps. The next evaluation reuses the output array, so copy with `.slice()` when saving a result. Call `reset()` after an unrelated timeline cut.

## Where do the springs and contacts enter?

1. The learned field carries the pose, load and overall motion. `pool` weights the mobile centre of each patch more than the attached rim and converts mm to metres.
2. `AdaptiveSpring` takes the difference between a reference spring and a predicted offset. A 300 ms low-pass estimate removes the slow part. A 35 ms attack and 140 ms release respond to sharp changes. The residual has a **2 mm per-side cap before projection**. The cap applies to the added spring term only.
3. `projectPair` limits excess seam stretch and separates nearby samples according to the local normal and each side’s freedom to move. It does not simulate full cloth. The public form has example anchors and one simplified pair of contact points. A different rig needs its own fit, edge budget and contact samples.

The [adaptive blend demo](https://trend29999.github.io/yuzu-softmotion/?load=hybrid&motion=run&view=map) uses a generic three-substep spring and applies the translation correction to a copy of each field. Direct drag and press gestures bypass the extra blend. The immersion and forearm modes isolate neural output. The live studio uses measured geometric constraints, and special poses can retain their own solvers. The in-browser chart samples the field before the shader tapers displacement near the seams.

## How was 2.1 tested?

`python -m tools.studio_benchmark` regenerates the [scores](../reports/studio-benchmark.json), [interactive traces](../reports/studio-traces.json) and [JavaScript fixture](../reports/studio-fixture.json) using the included [synthetic teacher](../softmotion/studio_teacher.py). Use Python 3.12, the pinned dependencies, and four CPU threads if you want to reproduce the reference environment. Small numerical differences can occur.

- **Challenge** uses seed 4812001. Eight shapes crossed with eight tasks and 16 clips per cell give 1,024 four-second clips. For each frame and point, sum the squared XYZ errors. Take the mean over frames, points and clips, then the square root. One chart line shows the dominant axis of the first clip’s centre point. The table uses the whole field. In the compact profile with arm compression, 2.1 is worse at 0.313 mm versus 0.266 mm for 2.0. See all 64 cells using **See benchmark**.
- **Paired loads** use the first 128 clips from seed 4610107 three times. The two additional passes vary just one channel, immersion or forearm support. The old model cannot see either channel. The experiment measures the value of that added information together with the updated weights. Its 384 evaluations cover 128 unique trajectories.
- **Historical studio evaluation** used 57 profiles beyond the old range. On 456 dry motion clips in those profiles, 3D RMSE changed from 2.333 to 0.701 mm. Those profiles were known during tuning. This was a test of new motions. The 2.0 baseline had a soft calibration near the old bounds. [Aggregate record](../reports/studio-summary.json). The original rig samples are excluded, so this historical comparison cannot be independently rebuilt from this release.
- **Runtime** used Node 24.14.1 on an Intel Core i9-14900HX. Two neural streams together took 0.346 ms at the median and 0.613 ms at p95 across 6,000 timed steps after 600 warm-ups. This excludes rendering, spring and contact work. The 60 Hz simulation clock does not guarantee a display frame rate. [Timing record](../reports/studio-speed.json) · `npm run perf`.

## What can go wrong?

The target is a synthetic four-layer lattice. No medical validation is claimed. The learned patch accepts one contact centre at a time. Very sharp impulses, unusual rigs and strong motion outside the calibrated range can cause poor fits or intersections. Network error alone cannot establish garment quality. Test the final deformed mesh and review contact visually in the target shot.

[Home](../README.md) · [Character and camera guide](goddess-collection.md) · [Citation](../CITATION.cff)
