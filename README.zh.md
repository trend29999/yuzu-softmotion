# Yuzu SoftMotion 2.1 · 女神系列的实时软组织动画

**[在线对比四种受力条件](https://trend29999.github.io/yuzu-softmotion/zh/?motion=run&load=hybrid&view=map)** · **[给水星柚拍一张写真](https://uncensorcloud.com/mercury-yuzu/?lang=zh&utm_source=github&utm_medium=readme&utm_campaign=softmotion_21#pose=run)** · [下载 2.1 权重](studio/yuzu-softmotion-studio.safetensors) · [English](README.md) · [日本語](README.ja.md)

水星柚跑步时，脚已经落地，身体会怎样回弹？如果换成在水中，或者有前臂托住，变化会有多大？Yuzu SoftMotion 是 [Goddess Collection 女神系列](https://uncensorcloud.com/zh/goddess-collection/?utm_source=github&utm_medium=readme&utm_campaign=softmotion_21) 的实时二次运动模型。每侧输入 24 个控制量，每秒计算 60 次，每次预测 81 个表面点的三维位移。

[![SoftMotion 2.1 受力对比与实时位移曲线](assets/preview.png)](https://trend29999.github.io/yuzu-softmotion/zh/?motion=run&load=hybrid&view=map)

进入演示，选「跑步」和「位移图」。**先暂停，再切换陆地、浸水、前臂承重、自适应混合。** 演示会用最近的动作历史重新计算，镜头和动作时刻都保持不变。也可以直接试试[单侧抬臂](https://trend29999.github.io/yuzu-softmotion/zh/?shape=uneven&pose=reach&view=grid)或[跳跃落地](https://trend29999.github.io/yuzu-softmotion/zh/?motion=jump&load=bearing)。

## T 台是她的，镜头是你的。

还记得《After Hours》里水星柚走到台前的那个转身吗？打开 [3D 工作室](https://uncensorcloud.com/mercury-yuzu/?lang=zh&utm_source=github&utm_medium=readme&utm_campaign=softmotion_21)，在「动作」里选「舞台步」，把镜头放低，等她转身时按下暂停。留住这个时刻，换三个机位，拍一组属于你的写真。

- **[跑步抓拍](https://uncensorcloud.com/mercury-yuzu/?lang=zh&utm_source=github&utm_medium=readme&utm_campaign=softmotion_21#pose=run)**。在落地、蹬地、腾空之间切换，比较「自适应三层混合」开关前后的回弹。
- **[旋转倒地](https://uncensorcloud.com/mercury-yuzu/?lang=zh&utm_source=github&utm_medium=readme&utm_campaign=softmotion_21#pose=fallSpin)**。在失衡的瞬间定格，绕到侧面看手臂如何承重。
- **[拍摄高清壁纸](https://uncensorcloud.com/zh/goddess-collection/#studio)**。手动摆姿，调整表情、灯光和景深，保存画面。

截至 2026 年 12 月 29 日，[女神系列](https://uncensorcloud.com/zh/goddess-collection/)有 **26 套衣装、68 个动作、11 个场景**。基础体验与衣装预览免费。衣装编辑需有效的 Plus、Pro 订阅或永久解锁。

[角色人气与下一位女神的研究](docs/roadmap.zh.md) · [三语关注度数据](reports/character-interest.md) · [工作室最新动态](https://uncensorcloud.com/zh/goddess-collection/updates/)

## 2.1 发布了什么

权重文件为 768,016 字节，包含 175,552 个可训练参数。公开版提供浏览器推理、PyTorch 批量推理、稳态初始化、合成模拟器，以及弹簧和衣物接触约束示例。人台演示使用简化绑定，完整的水星柚角色、衣装与专用碰撞系统保留在工作室内。

| 自建模拟器对比 | 片段数 | 2.0 误差 | 2.1 误差 |
| --- | ---: | ---: | ---: |
| 8 种体型与 8 类动作 | 1,024 | 0.292 mm | 0.277 mm |
| 同一批动作，陆地 | 128 | 0.583 mm | 0.583 mm |
| 同一批动作，浸水 | 128 | 7.169 mm | 0.495 mm |
| 同一批动作，前臂承重 | 128 | 4.111 mm | 1.980 mm |

误差按所有帧、全部 81 个采样点的三维位移计算均方根。2.0 只接收前 22 个通道，无法感知浸水和前臂承重。首组 64 个组合中有 51 个组合误差下降。结果只说明网络与合成模拟器的吻合程度，不能推断真人组织精度或衣物穿插率。

## 本地运行

使用 Node.js 24 与 Python 3.12。下载后在仓库根目录执行以下命令。

```sh
npm ci
npm run example
npm test
npm run build
python -m http.server 8080 --bind 127.0.0.1 --directory work/site
```

打开[本地演示](http://127.0.0.1:8080/zh/)。安装 `requirements.txt` 后执行 `python -m tools.studio_benchmark` 可重建公开评测。2.1 的内部训练数据不随仓库发布。

[输入与接入指南](docs/technical.md) · [权重目录](studio/) · [评测结果](reports/studio-benchmark.json) · [2.0 研究档案](docs/v2.zh.md) · [提交角色创意](https://github.com/trend29999/yuzu-softmotion/issues/new?template=character-study.yml)

原始代码和权重未单独指定再利用许可。[第三方组件声明](THIRD_PARTY.txt)。
