# 知点 Edu ProMAIC

[进入微积分课堂](https://edu-foundation.ecnu.edu.cn/promaic/) · [观看产品介绍](https://edu-foundation.ecnu.edu.cn/promaic/intro.mp4?v=2) · [填写交叉测试表](https://edu-foundation.ecnu.edu.cn/promaic/check.html) · [课程报告](docs/report.md) · [报告 PDF](docs/retrospection/知点课程总结.pdf)

[答辩 PPT](docs/slides/知点-主动智能体课程答辩.pptx) · [投屏 PDF](docs/slides/知点-主动智能体课程答辩.pdf) · [讲稿与问答](docs/slides/答辩讲稿.md) · [彩排入口与提词器](docs/slides/README.md)

大一学生课前预习，任课老师据此安排高数课上的讨论。看一份[联调作业](tests/lesson/pair.png)。学生独立题答对，第二次数值也选对了，选的理由却指向另一个数。老师决定要不要重讲时，可以往前看知点在学生开口前做了什么，也可以直接把[新题](tests/lesson/课堂辨析题.pdf)带进教室。

[从预习到课堂讨论，1 分 53 秒](docs/slides/课前到上课.mp4) · [自己换一个选项试试](docs/slides/README.md) · [作业、选题缺陷与复验](tests/lesson/README.md) · [公网应用 9068bf1](https://github.com/LJHSTO/edu-promaic/commit/9068bf177bfd3310367b12aa1741b9137971557f)

## 交叉用户测试

[TanTeam 反馈与 29 张复验截图](tests/TanTeam互测整改.md) · [先前组内预检](tests/公网黑盒交叉测试-20261224.md) · [观察员计时页](tests/首次使用计时.html) · [安全整改与等保对照](docs/software/等保三级软件整改与复验.md) · [12 月 24 日组内验收 PDF](docs/retrospection/知点公网复验与安全整改.pdf)

[TanTeam 的原始互测表](https://github.com/Cloudlove93/SkillStudio/blob/f5e205c1166505d9f2243725545657d3eaa833ff/tests/Edu-ProMAIC_agent_demo_user_test/%E7%94%A8%E6%88%B7%E6%B5%8B%E8%AF%95%E8%A1%A8-%E5%AD%A6%E7%94%9F%E7%89%88.md)记录了 21 项通过、12 项部分通过，推荐分 8/10。[12 月 24 日互测修订](https://github.com/LJHSTO/edu-promaic/commit/081ac20e9787cd32c699816c04b1e24210402d20)修复分屏下的退出和翻页、输入截断、发送后焦点丢失等问题。学生只提问时保留记录，第一次提交预测后才计入进行中。

验证主动性时，试着只改变前一次预测。两条选择都指向同一误解时，知点会先展示证据并询问。只有一条误选时，知点留出自查时间。此时查阅资料或写笔记，等待计时会暂停。

| 目的 | 从这里开始 |
|---|---|
| 第一次使用 | [打开知点](https://edu-foundation.ecnu.edu.cn/promaic/)，在函数图下选示例或自己提问。Enter 发送，Shift+Enter 换行。问题只在当前页面计算。 |
| 其他组测知点 | [给测试组的说明](tests/给测试组的说明.md) · [填写知点报告](https://edu-foundation.ecnu.edu.cn/promaic/check.html) · [Markdown 空表](tests/ProMAICagent_demo_user_test.md) |
| 我们测其他组 | [已交回的 SkillStudio 报告](tests/SkillStudioagent_demo_user_test.md) · [按 33 题操作](tests/交叉测试操作指南.md) · [填写其他组报告](https://edu-foundation.ecnu.edu.cn/promaic/check.html#peer) · [通用空表](tests/XXXagent_demo_user_test.md) |
| 复核工程实现 | [系统架构](docs/software/architecture.md) · [PostgreSQL 迁移与恢复](docs/software/PostgreSQL.md) · [原始测量与缺陷](docs/software/code_quality.md) · [自动检查](https://github.com/LJHSTO/edu-promaic/actions) |

班级协作需要组织者私发学生邀请码，教师独立开班需一次性开班码。请先独立试用，再看下面的演示路径。

[![知点产品介绍封面。点击观看 140 秒产品介绍](docs/software/media/原型封面.png)](https://edu-foundation.ecnu.edu.cn/promaic/intro.mp4?v=2)

[智能体工程实录（1 分 31 秒）](docs/software/media/智能体工程实录.mp4)从教师授权观察开始，展示教师退出后，学生如何触发一份备课建议。可以在画面中核对工具调用、时机对照、实际用量和审核结果。

[实际课堂操作录像（1 分 45 秒）](docs/software/media/答辩操作实录.mp4)取自隔离测试班，依次演示从学生预测到教师投屏的过程。画面保留中文字幕，适合答辩时口述。联调账号仅用于验证软件行为。

## 从学生的一次误选到教师的下一节课

[系统架构与中间件](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#architecture) · [技术选型](docs/software/architecture.md) · [真实调用与故障复验](docs/software/code_quality.md) · [OpenAPI 契约](docs/software/openapi.json) · [9068bf1](https://github.com/LJHSTO/edu-promaic/commit/9068bf177bfd3310367b12aa1741b9137971557f)

- 学生端用 LangGraph 条件路由决定时机。接受本次邀请时，程序已限定移点检查。DeepSeek 从三段候选里选择引用和提示方式，课堂据此请学生先预测。计算、判分和独立题禁助由课堂服务执行。
- 教师端采用有界工具循环。备课时可以检索 OpenMAIC 片段、计算两次操作的差异，再提交问题和课件建议。服务将触发证据、作答和待办一并写入 PostgreSQL 16，后台领取任务后再推理。
- 教师可以沿同一次帮助查看触发依据、实际节点、模型请求和用量。对照三种介入偏好时不改动作答。确认提案后先存为草稿，发布的新版本只影响新开学习。

![教师登录后看到本班自动生成的建议、课件引用和实际调用](docs/software/media/engineering/live-plan.png)

## 按节点查看一次操作

教师打开“智能体运行”，选择一次主动邀请，展开“少一条线索，会怎样？”。服务端保留作答、偏好、间隔和提醒次数，逐条去掉预测、理由、信心或往次记录再运行决策函数。这个对照不会写入新作答，也不再请求模型。学生可以在拖动实验中追问“第一次呢？”，系统按同页、同种情形、同一控件的最近两次提交重算。

[运行分析](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#invite)提供 10 条去标识的联调记录。先对照[预测 2 后等待](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#wait)和[预测 5 后先询问](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#evidence)，在后一条展开“只去掉本次预测”。再看[接受后的工具与引用](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#accept)。教师侧，两次自动观察都先查原声。模型一次[直接提交建议](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#automatic)，另一次[先做条件预演](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#prepared)。若是教师手动要求[动手比较](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#manual)，预演就是必做步骤。

教师在本班的“智能体运行”中导出 JSON，点“分析导出文件”，再选择“打开本机记录”。分析页只在浏览器内读取文件，按记录重算 P95、模型用量和降级次数。关闭文件即可回到联调样本。

## 看一次主动判断

在[课堂](https://edu-foundation.ecnu.edu.cn/promaic/)注册学生账号即可自主学习。想和教师共同验证，请在学生注册时或“我的课程 → 加入班级”输入班级邀请码。教师须使用一次性开班码注册，在自己的班级发布任务。

1. 打开“函数值与极限”。切到“概念讲解”，可以听原声或点选课件内容提问。展开回复中的材料依据，可以对照原文和讲解片段。
2. 点“开始图形探索”，预测“跟着变成 5”。第一道练习选 4。虽然练习只错了一次，两次选择都跟着实心点走。知点会主动询问要不要核对。这里按新账号默认偏好操作。
3. 接受邀请，在图形小检查中选“会跟着移动”。知点改用移动前后的数表。选“只有 x = 1 这一列”，知点就把原题交还给学生。练习中的小检查和独立题分别计数。
4. 在独立检查中判断新函数。教师打开本班学生的“回看”，点“用这组选择做对照”。只把预测改为“仍然是 2”，保留同一条练习误选。此时知点先等待。预演不修改学生记录。
5. 学生在“复习计划”里做一次独立回访。先提交结论，再选理由。教师也能在学生开始前预览并布置回访。两步提交后，学生看解析，教师按最近一轮结果选择课堂讨论题。

![真实工作台中的课件与知点助教](docs/software/media/defense/classroom.png)

也可以从新的学习记录直接打开“拖动实验”，选“跳跃间断”，把分界点依次调到 0.5 和 1。知点邀请学生对照这两次操作。学生选择“让知点演示一次”后，知点在课件副本中重现参数。原实验和原题都保留。每轮讲解与图形探索最多发起一次这类邀请。

## 验证教师退出后仍能自动备课

教师在单独的测试班发布“函数值与极限”。进入“智能备课”，把同类误选阈值设为 1 人，开启一次观察后退出。在线备课需要账号和本次后台操作两次授权，默认使用本地课包。让一名学生进入该班任务，在首轮练习中出现误选。

教师重新登录，在“智能备课”核对触发人数、开场问题与引用原声。“智能体运行”里的蓝色路径表示当次执行过的节点。尝试放弃建议，或写入草稿后去“课程管理”核对版本，均可验证学生原任务是否保持原样。

![同一轮帮助从邀请、换工具到退出的记录](docs/software/media/engineering/live-ops.png)

## 选对了，理由也成立吗？

[周四一班的作业](tests/lesson/pair.png)中，极限选了 9，理由选了“单独规定的值决定附近的趋势。”可题里的单点值是 12。教师点“课堂投屏”，换一组数字，先听学生解释，再揭晓。若当时换选曲线断开的理由，投屏问题也会[随之变化](tests/lesson/contrast.json)。

![课堂投屏中的新问题与两种理由](tests/lesson/board-main.png)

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
git clone https://github.com/LJHSTO/edu-promaic.git
cd edu-promaic
npm ci --ignore-scripts
npm run admin -- codes 1
npm start
```

打开 [本机工作台](http://127.0.0.1:3000/)。上面的管理命令生成一枚本机教师开班码，教师注册时使用。学生可以先注册。独立浏览器或普通窗口加无痕窗口适合同时操作师生两端。注册后的恢复码只显示一次，需自行保管。

公网使用 PostgreSQL 16.16 和 `pg` 连接池。按上述步骤本机默认使用 SQLite，首次启动会创建 `output/platform/`，其中包括数据库与本机存储密钥。要保留账号，备份时需同时保护好数据库与对应的密钥。课程检索、数值工具、主动邀请和判分可在本机运行。配置推理服务且用户开启在线讲解后，系统才会请求 DeepSeek。[部署与恢复](docs/software/deployment.md) · [安全设计与等保对照](docs/software/security.md)

需要复现公网存储行为时，参考 [PostgreSQL 快速启动](docs/software/PostgreSQL.md)，在独立测试环境运行 `bash tests/system/postgres.sh`。

## 亲手试一次课前预习和回访

安装锁定依赖和 Chrome 后，在仓库根目录运行 `node scripts/rehearse.js --lesson`。学生窗口已做预测，第一道练习还没有提交。教师窗口停在学习概览。按[两分钟操作顺序](docs/slides/README.md)交完练习、独立题和两步回访，把理由换成“只要曲线在这一点断开，双侧极限就不存在。”检查匿名投屏上出现了哪一句解释。关掉两个窗口，下次可以重来。

- `node scripts/rehearse.js --lesson --check` 自动检查从邀请到课堂讨论。单交数值时没有投屏题，交齐后保留所选解释，原首答不变。
- `node scripts/rehearse.js --check` 自动检查教师退出后两名学生触发观察。教师重登复核，再将建议写入草稿。去掉 `--check` 可亲自接手审核。

两种本机彩排都使用临时内存库和课包。真实模型运行见[公网联调](tests/lesson/README.md)。

## 工程验证

[12 月 27 日回归](tests/lesson/verification.json)通过 223 项单元与集成、73 项专项、47 项浏览器、9 项 PostgreSQL 专项和 2 项受保护入口测试。33 项课堂浏览器场景在 PostgreSQL 上另跑一遍。核心引擎和后端行覆盖率 96.13%。[选题缺陷 #44](https://github.com/LJHSTO/edu-promaic/issues/44)通过改变错误理由复现，保留[十组前后对照](tests/lesson/contrast.json)。

[40 条接口](docs/software/openapi.json)由 Zod 输入定义生成。登录保护可在“账号设置 → 账号与安全”下开启。账号恢复码和二次验证备用码请分开保管。

12 月 27 日，30 个已登录的合成账号在本机 PostgreSQL 16.16 上同步操作九课。关闭在线推理，十分钟内 [3,600 次课堂请求](tests/lesson/classroom.json)均成功，P95 为 52.564 ms。[另测集中入场](tests/lesson/entry.json) · [上一轮负载记录与测量方式](docs/software/code_quality.md)


```sh
npm run check
npm run lint
npm run test:coverage
npm run test:eval
npm run api:contract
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
- [提交与 GitHub 检查](https://github.com/LJHSTO/edu-promaic/actions) · [缺陷记录](https://github.com/LJHSTO/edu-promaic/issues?q=is%3Aissue%20%E7%BC%BA%E9%99%B7) · [许可证](LICENSE)
