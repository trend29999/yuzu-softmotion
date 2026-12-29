---
title: Yuzu SoftMotion 2
emoji: 🌀
colorFrom: blue
colorTo: purple
sdk: static
app_file: index.html
fullWidth: true
short_description: Adjust shape and pose for neural soft tissue animation
models:
  - trend2003/yuzu-softmotion
tags:
  - character-animation
  - soft-body
  - threejs
  - webgl
  - physics
  - browser
---

# Yuzu SoftMotion 2

[Asymmetric reach](https://trend2003-yuzu-softmotion.static.hf.space/?lang=en&shape=uneven&pose=reach) · [Side-lying motion map](https://trend2003-yuzu-softmotion.static.hf.space/?lang=en&shape=close&pose=side&view=map) · [Face-up grid](https://trend2003-yuzu-softmotion.static.hf.space/?lang=en&shape=round&pose=supine&view=grid) · [Jump with a lower-set profile](https://trend2003-yuzu-softmotion.static.hf.space/?lang=en&shape=low&motion=jump&panel=shaping)

Select **Asymmetric** in **Shape**, then **One arm up** in **Pose**. Use **Mirror pose** and watch the load switch sides while the geometry stays the same. Try **Side-lying**, switch to **Motion map** and compare left and right along the X axis. Drag the fabric and release it to see how each region settles. Drag the background to rotate.

Six shape controls per side, shoulder loads, torso rotation, garment support and local contact drive a 763.2 kB neural model. It runs locally at a 60 Hz simulation step. Import or export a shape profile in JSON. A 2D view is available when WebGL 2 is unavailable.

**See benchmark** lets you inspect 64 combinations of held-out shapes and actions. The errors measure agreement with a synthetic simulator. This research preview does not measure human tissue, solve full cloth collisions or detect anatomy.

[Weights, source and evaluation](https://huggingface.co/trend2003/yuzu-softmotion) · [Bring your own mesh](https://huggingface.co/trend2003/yuzu-softmotion/blob/main/RIG.md) · [中文说明](https://huggingface.co/trend2003/yuzu-softmotion/blob/main/README.zh.md) · [Third-party notices](https://huggingface.co/spaces/trend2003/yuzu-softmotion/blob/main/THIRD_PARTY.txt)

## Mercury Yuzu 3D Studio · 水星柚 3D 工作室

Explore character posing, outfits and expressions in [Mercury Yuzu 3D Studio](https://uncensorcloud.com/mercury-yuzu/?lang=en&utm_source=huggingface&utm_medium=space_card&utm_campaign=yuzu_softmotion). This standalone demo is maintained separately.

[左右不对称与单侧抬臂](https://trend2003-yuzu-softmotion.static.hf.space/?lang=zh&shape=uneven&pose=reach) · [窄间距侧卧位移图](https://trend2003-yuzu-softmotion.static.hf.space/?lang=zh&shape=close&pose=side&view=map) · [圆润型仰卧网格](https://trend2003-yuzu-softmotion.static.hf.space/?lang=zh&shape=round&pose=supine&view=grid) · [低垂型跳跃](https://trend2003-yuzu-softmotion.static.hf.space/?lang=zh&shape=low&motion=jump&panel=shaping)

在「胸型」中选择「左右不对称」，切到「姿态」选择「单侧抬臂」，再点击「镜像姿态」。试试「侧卧」和「仰卧」，比较不同重力方向下两侧的稳定位置。打开「位移图」可以观察局部形变。在「胸型」面板导入或导出六项几何参数，文件仅在浏览器本地处理。

「查看评测」包含 64 组预留胸型与动作的对照结果，误差参照自建模拟器，未经真人测量验证。前往[水星柚 3D 工作室](https://uncensorcloud.com/mercury-yuzu/?lang=zh&utm_source=huggingface&utm_medium=space_card&utm_campaign=yuzu_softmotion)体验角色摆姿、换装与表情调整。
