# 知点 Edu ProMAIC

[进入微积分课堂](https://edu-foundation.ecnu.edu.cn/promaic/) · [观看产品介绍](https://edu-foundation.ecnu.edu.cn/promaic/intro.mp4?v=2) · [填写交叉测试表](https://edu-foundation.ecnu.edu.cn/promaic/check.html) · [课程总结报告](docs/retrospection/课程总结报告.md) · [下载 PDF](docs/retrospection/知点课程总结.pdf) · [答辩讲稿](docs/slides/答辩讲稿.md)

学生把一个点的函数值当成极限，自己却没有意识到。等到他提问，老师可能已经错过了这次预习中最值得讨论的一步。知点在学生读课件、动手探索和作答时寻找相互印证的线索。它先询问学生是否愿意核对，必要时换一种讲法。换题独立检查时，知点收起帮助。

[![知点产品介绍封面。点击观看 140 秒产品介绍](docs/software/media/原型封面.png)](https://edu-foundation.ecnu.edu.cn/promaic/intro.mp4?v=2)

[实际课堂操作录像（1 分 45 秒）](docs/software/media/答辩操作实录.mp4)取自隔离测试班，依次演示从学生预测到教师投屏的过程。画面保留中文字幕，适合答辩时口述。联调账号仅用于验证软件行为。

## 看一次主动判断

在[课堂](https://edu-foundation.ecnu.edu.cn/promaic/)注册学生账号即可自主学习。想和教师共同验证，请在学生注册时或“我的课程 → 加入班级”输入班级邀请码。教师须使用一次性开班码注册，在自己的班级发布任务。

1. 打开“函数值与极限”。切到“概念讲解”，可以听原声或点选课件内容提问。展开回复中的材料依据，可以对照原文和讲解片段。
2. 点“开始图形探索”，预测“跟着变成 5”。第一道练习选 4。虽然练习只错了一次，两次选择都跟着实心点走。知点会主动询问要不要核对。这里按新账号默认偏好操作。
3. 接受邀请，在图形小检查中选“会跟着移动”。知点改用移动前后的数表。选“只有 x = 1 这一列”，知点就把原题交还给学生。练习中的小检查和独立题分别计数。
4. 在独立检查中判断新函数。教师打开本班学生的“回看”，点“用这组选择做对照”。只把预测改为“仍然是 2”，保留同一条练习误选。此时知点先等待。预演不修改学生记录。
5. 学生在“复习计划”里做一次独立回访。先提交结论，再选理由。教师也能在学生开始前预览并布置回访。两步提交后，学生看解析，教师按最近一轮结果选择课堂讨论题。

![真实工作台中的课件与知点助教](docs/software/media/defense/classroom.png)

也可以从新的学习记录直接打开“拖动实验”，选“跳跃间断”，把分界点依次调到 0.5 和 1。知点邀请学生对照这两次操作。学生选择“让知点演示一次”后，知点在课件副本中重现参数。原实验和原题都保留。每轮讲解与图形探索最多发起一次这类邀请。

## 选对了，理由也成立吗？

一次联调中，学生判断极限为 21，理由却选了“单独规定的值决定附近的趋势”。这两步分开记。教师点“课堂投屏”，全班看到一组新条件和两种解释。先讨论，再揭晓。投屏隐藏名单和原始作答。

![课堂投屏中的新问题与两种理由](docs/software/media/defense/debate-room.png)

学生还可以直接说“用 0.01 的间隔列张表”，再说“再缩小十倍”。知点按当前课节和上一次间隔实际重算。选择“课程资料”能检索课件、听原声、跨设备收藏。进入独立题和回访时，当前答题页收起这些工具。

## 能使用的课程

| 单元 | 课节 |
|---|---|
| 函数与表征 | 函数与表征 |
| 极限与连续 | 函数值与极限、约分条件与极限、左极限与右极限、连续性与补点 |
| 导数与变化率 | 从割线到导数、切线与线性近似、复合函数求导 |
| 积分与累积 | 积分与累积 |

9 节课使用 10 个知识点的 35 份 OpenMAIC 教学资源及 72 段讲解。原版画布、例题推理、可调参数的实验和关系图随仓库分发。[课件清单](data/course-packs/openmaic/catalog.json) · [来源与授权](data/course-packs/openmaic/NOTICE.txt) · [产品设计](docs/software/产品设计.md) · [可下载视频与字幕](docs/software/video/README.md)

## 本地运行

使用 Node.js 22.16 或更新版本。首次安装需要 npm，已打包课件可以直接运行。执行以下命令检出课堂版本。

```sh
git clone --branch codex/flipped-classroom-mvp https://github.com/LJHSTO/edu-promaic.git
cd edu-promaic
npm ci --ignore-scripts
npm run admin -- codes 1
npm start
```

打开 [本机工作台](http://127.0.0.1:3000/)。上面的管理命令生成一枚本机教师开班码，教师注册时使用。学生可以先注册。独立浏览器或普通窗口加无痕窗口适合同时操作师生两端。注册后的恢复码只显示一次，需自行保管。

本机首次启动会创建 `output/platform/`，其中包括数据库与本机存储密钥。要保留账号，备份时需同时保护好数据库与对应的密钥。课程检索、数值工具、主动邀请和判分可在本机运行。配置推理服务且用户开启在线讲解后，系统才会请求 DeepSeek。[部署与恢复](docs/software/deployment.md) · [安全设计与等保对照](docs/software/security.md)

## 工程验证

```sh
npm run check
npm run lint
npm run test:coverage
npm run test:eval
npm run test:e2e
npm run test:protected
node scripts/benchmark-platform.js --quick
npm run quality:duplicates -- --threshold 0
npm audit
```

浏览器测试使用本机 Chrome。测试覆盖师生权限、版本隔离、课件恢复、同一误选下的决策差异、切换工具、独立检查和回放。自动测试使用临时账号和可控的模型返回。运行 `node scripts/benchmark-platform.js` 可用 30 个隔离账号同步完成 9 节课，约 10 分钟。公网联调记录单独保留。

- [老师的 33 个检查项与复现路径](tests/交叉测试预检.md) · [模型问句与实际回复核对](tests/eval/问答复核.md) · [答辩讲稿](docs/slides/答辩讲稿.md)
- [单元测试用例](tests/unit/测试用例.md) · [集成测试用例](tests/integration/测试用例.md) · [交叉测试空表](tests/ProMAICagent_demo_user_test.md)
- [系统架构](docs/software/architecture.md) · [接口](docs/software/接口说明.md) · [决策依据](docs/algorithm/research.md) · [质量记录](docs/software/code_quality.md)
- [提交与 GitHub 检查](https://github.com/LJHSTO/edu-promaic/pull/21) · [缺陷记录](https://github.com/LJHSTO/edu-promaic/issues?q=is%3Aissue%20%E7%BC%BA%E9%99%B7) · [许可证](LICENSE)
