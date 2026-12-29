# Bringing SoftMotion 2.1 to another mesh

[Motion lab](https://trend29999.github.io/yuzu-softmotion/) · [Python adapter](softmotion/rig.py) · [Working example](tools/transfer.py) · [Input contract](docs/technical.md)

The network animates a local patch. To use a different topology, bind a selected region of the rest mesh once, then feed the torso animation to the model. Every frame returns an XYZ offset for each selected vertex, in the same vertex order. This helper works with arrays in memory. All files remain local.

## Start with the example

```sh
python -m pip install -r requirements.txt
python -m tools.transfer
```

The example generates left and right sports-form patches with 1,023 and 1,505 vertices, a torso turn with one arm lifting and 300 frames of predicted offsets. Find the output in `work/transfer`. You can load `yuzu-profile.json` from the **Shape** tab of the browser demo.

## Prepare a neutral surface

1. Work in an upright torso-local frame. Use metres, +X toward the wearer's left, +Y up and +Z forward. Place X = 0 on the centreline or provide `midline`. The two sides of the character are always named from the wearer's perspective.
2. Select a front-facing surface patch on each side, including the attachment boundary. Retain vertex indices in the same order as the points. Remove unrelated clothing layers, the back of the torso, arms and any duplicate internal surfaces. Select enough vertices to cover the perimeter and the deepest region.
3. Save the selected arrays as an NPZ with keys `left` and `right`, each of shape `[N,3]`. They may have different vertex counts. Pass an optional artist-painted mask to `Patch.fit` when using the Python API. Weight 0 pins a vertex. Weight 1 keeps the normal edge falloff.

```sh
python -m softmotion.rig work/transfer/selected.npz --out work/fit.json
```

The tool estimates footprint, projection, vertical position, fullness and centre spacing. A known chest wall Z can be supplied as `wall_z`. The generic fitter clips shape values to the common 2.0 range. A custom 2.1 calibration can use the wider bounds in [the studio domain](studio/studio-domain.json). Check `patch.clipped` for out-of-range indices. Nonuniform vertex density, a poor boundary, strong rest-pose rotation and unusual proportions can bias the estimates. Adjust the six sliders visually if needed.

## Animate and apply

This example runs after `python -m tools.transfer`. Replace the arrays with animation samples from your own rig. Sample the torso origin, rotation and arm vector at 60 Hz. The first two frames start with zero inertial acceleration. Prepend a rest or pre-roll section if the clip starts in a loaded pose.

```python
import numpy as np
import torch
from softmotion.rig import Patch
from softmotion.studio import Studio

with np.load("work/transfer/selected.npz", allow_pickle=False) as data:
    vertices = data["left"]
patch = Patch.fit(vertices, "left")
n = 180
torso = np.repeat(np.eye(3)[None], n, axis=0)
origin = np.zeros((n, 3))
origin[:, 1] = 0.018 * np.cos(np.arange(n) * 0.24)
arm = np.tile([0.0, -1.0, 0.0], (n, 1))
drive = patch.inputs(torso, origin, arm_direction=arm, support=0.45)
# The generic fitter emits the common 22 controls. Add water and bearing.
drive = np.pad(drive, ((0, 0), (0, 2)))
net = Studio.load()
with torch.inference_mode():
    field = net(torch.from_numpy(drive)[None])[0].numpy()
offsets = patch.offsets(field)
animated = vertices[None] + offsets
print(animated.shape)  # (180, 1023, 3)
```

Use the same weights for both sides. Bind each side independently. Apply offsets once on the already posed geometry in torso space, then transform back to world space. In an engine with post-skinning world vertices, rotate the local offset into world axes before adding it. Do not apply the same displacement twice. Large clips can be processed in chunks with 140 frames of prior history. Discard the overlapping outputs, or keep independent JavaScript streams.

- `torso` and optional `pelvis` use proper local-to-world rotation matrices. Remove scale and shear first. The adapter computes relative twist when both matrices are available.
- `arm_direction` is the world-space vector from shoulder to elbow. Elevation is estimated from its local up component. You may supply `lift` from 0 to 1 directly. `compression` is an independent artist control, also 0 to 1.
- `contact` is either one five-vector or a sequence. The first three values are target drag offsets in millimetres, the last two are the U,V centre. X is already outward in the local patch frame. Set the drag target to zero when contact ends.
- `patch.offsets` bilinearly samples the field onto the chosen surface and returns metres. The demo uses a separate cubic shader with a sports-form-specific fit and seam damping. The helper's output will differ at seams.

## Exchange shape settings

The browser accepts local JSON files up to 8 KiB. Each array contains six normalized values in the order projection, width, height, drop, upper fullness and spacing. Each value is in [−1,1]. The file carries geometry only.

```json
{
  "format": "Yuzu-SoftMotion-2",
  "left": [0.51, 0.34, 0.21, 0.36, -0.36, 0.35],
  "right": [-0.16, -0.22, -0.08, -0.08, 0.16, 0.07]
}
```

Pass the adjusted six-vector as `profile=` when calling `Patch.fit`. Check extreme movements, clothing layers and self-contact in your target engine. The adapter does not identify anatomy, infer real material properties, fit a skeleton or solve collisions.

## 中文接入要点

先运行 `python -m tools.transfer` 看一套完整例子。将角色恢复到直立参考姿态，使用米为单位的躯干局部坐标。X 正向指向角色自己的左侧，Y 向上，Z 朝前。在左右两侧分别选择一层连续的前表面顶点并保留边界。可传入权重蒙版，让接缝和不应移动的点保持固定。

把两个点集保存为键名为 `left`、`right` 的 NPZ，运行 `python -m softmotion.rig 你的文件.npz --out work/fit.json`。在在线演示「胸型」里导入 JSON，检查后可以继续手调。导入只在浏览器本地进行。导出文件包含几何参数，不含网格、衣物材质或骨骼数据。

实际接入时，按 60 Hz 提供躯干的位置和旋转，可选传入骨盆旋转和肩到肘方向。位移按原顶点顺序返回，单位为米，需在正确的局部坐标系应用一次。顶点密度不均、选区过大或输入单位错误都会影响拟合。请检查被限幅的参数、接缝和极端姿态下的穿插。
