# 知点产品介绍

[在线播放](https://edu-foundation.ecnu.edu.cn/promaic/intro.mp4?v=2) · [仓库成片](../media/原型完整体验.mp4) · [同步字幕](产品介绍.srt) · [进入课堂](https://edu-foundation.ecnu.edu.cn/promaic/)

140 秒，1920 × 1080，30 fps。原片的 15 个场景和六处点击声保持原时序。本版在原有 Remotion 组件中更新了四单元课程页和帮助偏好，插入 OpenMAIC 例题原页。片中的师生操作按示例情境编排。

| 时间 | 画面中发生的事 |
|---|---|
| 00:00–00:25 | 进入工作台，选择“函数值与极限”和帮助方式。 |
| 00:25–00:45 | 逐步展开左右趋近的推理，先预测“跟着变成 5”，练习时又选 4。 |
| 00:45–01:04 | 知点关联两次选择，学生接受邀请，展开课内依据。 |
| 01:04–01:26 | 图形检查没通过，知点换用数表。学生发现只有一列变化，回到原题写下理由。 |
| 01:26–01:47 | 换一个函数，学生独立选出 3，再回看帮助记录。 |
| 01:47–02:20 | 教师回放另一位学生的误选，预览条件对比，发布新版。 |

## 编辑和复现

- [平台界面.tsx](平台界面.tsx) 绘制工作台、动态函数图、对照表和教师时间线。[Film.tsx](Film.tsx) 负责镜头、字幕、封面与音轨。
- [场景.json](场景.json) 记录时长、字幕、抽检帧和点击时点。[界面检查.cjs](界面检查.cjs) 以浏览器实测坐标重建 [点击位置.json](点击位置.json)，检查中文排版。
- `public/openmaic-0.png` 到 `openmaic-3.png` 分别来自已登录课堂“函数值与极限 → 例题推理”原页及三次展开后的内容区。产品运行时由 [课件播放器](../../../code/frontend/platform/player.js) 加载课件并接收事件。
- 在本目录运行 `npm ci`。设置 `CHROME_PATH` 指向 Chrome，`ZHIDIAN_PLAYWRIGHT_MODULE` 指向仓库安装的 playwright-core 目录。运行 `node 界面检查.cjs`、`node 渲染.cjs --stills` 后，检查根目录下的 `output/v3`。
- 复用成片音轨时先保留原文件，再运行 `node 渲染.cjs --picture-only`。在仓库根执行下列命令，原音轨直接复用，输出写入新文件。

```sh
ffmpeg -i output/v3/picture.mp4 -i docs/software/media/原型完整体验.mp4 \
  -map 0:v:0 -map 1:a:0 -c copy -movflags +faststart output/v3/知点-产品介绍.mp4
```

[声音事件.json](声音事件.json) 记录原音轨的时间点。配乐为 Francisco Alvear 的 [Dreamy Jazz](https://assets.mixkit.co/music/645/645.mp3)，授权说明见 [Mixkit](https://mixkit.co/license/modal/musicFree/)。如需重新混音，先把获准使用的曲目保存为 `output/v3/dreamy-jazz.mp3`，设置 `FFMPEG_PATH`，使用装有 NumPy 的 Python 运行 [混音.py](混音.py)，再执行 `npm run render`。原始配乐不随源码分发。
