# 知点质量与性能记录

## 2026 年 12 月 26 日　师生答辩班与课堂负载

[公网版本 081ac20](https://github.com/LJHSTO/edu-promaic/commit/081ac20e9787cd32c699816c04b1e24210402d20) · [本次汇总](media/engineering/20261226/verification.json) · [交叉测试整改](../../tests/TanTeam互测整改.md) · [自动检查](https://github.com/LJHSTO/edu-promaic/actions)

**邀请依据。** 公网独立班使用合成账号。第一人预测 2 再选 4，服务返回等待。第二人预测 5 再选 4，课堂先询问。去掉预测后的动作是[保持安静](media/engineering/20261226/compare.png)。接受后，模型调用一次，选用 `check_point`。服务总时长 687.01 毫秒，其中模型调用 669.49 毫秒。误判后换数表和收起引导分别用时 7.53、5.83 毫秒，未再请求模型。

**教师离线备课。** 教师在前两人提交后开启一次观察并退出。第三人误选达到一人阈值。处理器调用检索、条件预演、提交提案三个工具，服务端用时 1,801.41 毫秒。提案引用例题第 2 段，教师可听到原声，发布版保持 v1.0。[公开记录](media/engineering/20261226/public-runtime.json)仅保留教学工具、判断和耗时等字段，导入[运行分析](https://edu-foundation.ecnu.edu.cn/promaic/trace.html)可复核 7 条记录、4 次模型请求、3,897 tokens。[学生执行图](media/engineering/20261226/tutor-graph.png) · [教师执行图](media/engineering/20261226/teacher-graph.png) · [待审核建议](media/engineering/20261226/auto.png)

**本机回归。** 220 项单元与集成、73 项专项评测、46 项浏览器、2 项受保护入口和 9 项 PostgreSQL 测试通过。33 项浏览器用例在 PostgreSQL 16.16 上复跑。行、分支、函数覆盖率分别为 96.10%、93.20%、96.76%，统计范围为后端与核心引擎。语法、静态检查、重复检查和依赖审计通过。新增 [E2E-46](../../tests/e2e/rehearsal.test.js) 用 3 个独立浏览器会话和内存 SQLite 跑完整彩排。

| 负载范围 | 成功 / 请求 | P50 | P95 | P99 |
|---|---:|---:|---:|---:|
| 课堂全部操作 | 3,600 / 3,600 | 26.788 ms | 46.408 ms | 59.252 ms |
| 其中提交答案 | 1,350 / 1,350 | 31.810 ms | 57.085 ms | 61.933 ms |
| 另测集中注册 | 30 / 30 | 593.616 ms | 1,177.058 ms | 未汇总 |
| 另测集中登录 | 30 / 30 | 574.888 ms | 1,140.471 ms | 未汇总 |

macOS arm64，10 个逻辑核心，16 GiB，Node.js 26.13，PostgreSQL 16.16。使用本机 HTTP，关闭外部推理。课堂测量从登录后开始。30 个账号每 5 秒一批同步操作，10 分钟 120 批，首课十人阈值触发一次。耗时排序后取第 ⌈0.95 × 样本数⌉ 项。原始样本保留批次、操作、起始偏移和用时。复现时先按[数据库说明](PostgreSQL.md)指向隔离测试库，再分别执行 `node scripts/benchmark-platform.js --samples` 和 `node scripts/benchmark-entry.js`。[课堂样本](media/engineering/20261226/classroom.json) · [入场数据](media/engineering/20261226/entry.json)

## 2026 年 12 月 24 日　公网复验

[发布提交 222adbf](https://github.com/LJHSTO/edu-promaic/commit/222adbf5311576f6f4d741ea7ec3b7e3811bfbc5) · [自动检查](https://github.com/LJHSTO/edu-promaic/actions/runs/51471587532) · [33 项复验](../../tests/公网黑盒交叉测试-20261224.md) · [运行数据](media/engineering/20261224/verification.json) · [安全整改](等保三级软件整改与复验.md)

213 项单元与集成、73 项专项评测、40 项浏览器测试和 2 项受保护入口测试通过。核心引擎和后端的行、分支、函数覆盖率分别为 95.94%、92.84%、96.58%。本机时钟跳变期间曾有登录、音频和控件超时。重启测试进程后 40 项通过，GitHub 的独立流水线也通过。PostgreSQL 专项 9 项，另在 PostgreSQL 重跑其中 28 项课堂浏览器测试。后者是同一组场景，不重复累加。

在文档与观察员工具提交后的 [PR 第一次检查](https://github.com/LJHSTO/edu-promaic/actions/runs/51474271502/attempts/1)中，Windows Node.js 24 的本机作答请求出现一次连接重置，耗时 7,562 毫秒。[同一提交第二次检查](https://github.com/LJHSTO/edu-promaic/actions/runs/51474271502/attempts/2)通过。另用本机 SQLite 连跑 3 轮，各 3,600 次请求均成功。发生重置的原因尚未确定，保留首次失败和后续复验记录。

[本机短轮测量](media/engineering/20261224/postgres-local.json)使用 PostgreSQL 16.16，30 名合成学生、9 节课、120 批，3,600 次请求返回 200。P50 为 16.428 ms，P95 为 47.134 ms，P99 为 116.716 ms。关闭外部推理，不计媒体加载，批次间不设间隔。这次检验并发一致性。下面的十分钟记录使用另一组间隔设置。

## 2026 年 12 月 23 日　PostgreSQL 与交叉测试

[课堂版本 17aaf95](https://github.com/LJHSTO/edu-promaic/commit/17aaf9538cac61f9ada42ab0b410b410d36afebe) · [自动检查](https://github.com/LJHSTO/edu-promaic/actions/runs/51360404013) · [八个并发与恢复用例](../../tests/postgres/classroom.test.js) · [复现与回退](PostgreSQL.md) · [入口的原始缺陷 #34](https://github.com/LJHSTO/edu-promaic/issues/34)

| 检查 | 本轮结果 | 取证范围 |
|---|---|---|
| 单元与集成 | 198 / 198 | `npm run test:coverage`。后端与核心引擎行 95.94%，分支 93.05%，函数 96.65%。分母包含新驱动与迁移模块，未合并 PostgreSQL 独立进程的覆盖率。 |
| 问答与策略 | 73 / 73 | `npm run test:eval`，包括课内工具、拒答与策略输入。[问答复核](../../tests/eval/问答复核.md) |
| 浏览器 | 36 / 36 | `npm run test:e2e`。新增未登录断网读图、通用表续填与导出。在 PostgreSQL 上另跑同一套中的 24 项账号课堂用例，全部通过。 |
| PostgreSQL 16 | 8 / 8 | 迁入迁出、同码注册、重复事件、双处理器、草稿冲突、并发配额、写失败回滚、异常快照。CI 另验备份读回。 |
| 系统测试 | 2 + 2 | 机构令牌入口和 Nginx 网关。当前课堂为项目账号与 Caddy，独立核对公网。 |
| 静态检查 | 语法、ESLint、契约均通过 | jscpd 指定目录重复块 0，根锁文件 npm audit 报告 0，课程静态扫描器对 `code` 命中 0。 |

### 三段独立测量

**入场。** [入场脚本](../../scripts/benchmark-entry.js)在空的临时 PostgreSQL 中并行注册 30 名合成学生，再同时登录。每段 30 次均返回 200，注册 P50 / P95 为 781.572 / 1,356.435 ms，登录为 591.339 / 1,165.675 ms。审计通过。[汇总数据](media/engineering/pg-entry-17aaf95.json)

**课堂操作。** [测量脚本](../../scripts/benchmark-platform.js)使用 macOS arm64、10 个逻辑核心、16 GiB、Node.js 26.13.0、PostgreSQL 16.16。本机 HTTP 回环，模型关闭。注册完成后，30 人每 5 秒同步发一批，共 120 批、9 节课、600.001 秒。计时包含 HTTP 和业务处理。观察阈值为 10 人，生成 1 份自动备课。按最近秩复算 [3,600 条原始记录](media/engineering/pg-classroom-17aaf95.json)与各动作分位数。

| 请求 | 样本 | P50 / ms | P95 / ms | P99 / ms | 最大 / ms | 非 200 |
|---|---:|---:|---:|---:|---:|---:|
| 全部课堂动作 | 3,600 | 25.768 | 53.288 | 99.262 | 248.771 | 0 |
| 其中的选择作答 | 1,350 | 30.061 | 62.806 | 86.721 | 105.415 | 0 |

**公网模型。** [去标识节点与用量](media/engineering/pg-model-17aaf95.json)来自单独的合成班。教师授权观察 1 人并退出，学生做出预测及误选。学生邀请 28.01 ms、0 次调用。接受后 670.25 ms、1 次调用、730 tokens。切换方式 6.47 ms、撤去帮助 5.23 ms，均在本地完成。后台检索原声、预演条件、提交提案共 3 次模型调用，3,169 tokens，待审结果耗时 2,019.43 ms。时长取自服务内单次追踪，独立于上表的 HTTP 分位数。

### 早期决策接口的固定规格复跑

[GitHub Actions](https://github.com/LJHSTO/edu-promaic/actions/runs/51360389454)使用 4 核、8 GiB。预热 100 次，纯规则和串行 HTTP 各测 1,000 次。并发为 30 人每 5 秒一批，持续 600 秒。仅测 `/api/decision/evaluate` 与规则函数，不含登录、课堂库及推理。[环境、阈值和逐次耗时](media/engineering/decision-benchmark-17aaf95.json)

| 路径 | P50 / ms | P95 / ms | P99 / ms | 失败率 |
|---|---:|---:|---:|---:|
| 规则函数 | 0.000962 | 0.002084 | 0.002575 | 函数计时 |
| 串行 HTTP | 0.560 | 0.904 | 1.045 | 0 / 1,000 |
| 并发 HTTP | 12.733 | 21.039 | 24.342 | 0 / 3,600 |

### 公网复验

48 个公开资源逐字节一致，产品视频摘要一致，分段请求 206。复核迁移前的教师和四名合成学生，保留待审建议、可播放音轨、未完成邀请、已完成和未开始状态。首屏加载后断网可回答本图问题，320 至 1,440px 八种宽度检查输入及布局。通用测试表可在断网后填写、保存草稿、重新读入和导出。12 月 24 日由其他组独立填写[用户报告](../../tests/给测试组的说明.md)，首次使用耗时与主观判断待收回。

## 2026 年 12 月 20 日回归

[课堂运行版本 1c3d488](https://github.com/LJHSTO/edu-promaic/commit/1c3d4884230cd1e149dcd4bda92bf9bca6ebf734) · [Windows 临时目录清理修复](https://github.com/LJHSTO/edu-promaic/commit/7b9be1bacc66b3dccce45f2efc66ba9a425ca9fe) · [四组 CI 复验](https://github.com/LJHSTO/edu-promaic/actions/runs/50647951666) · [缺陷复验](code_review.md)

| 执行命令 | 结果与范围 |
|---|---|
| `npm run check`、`npm run lint` | JavaScript 语法和配置的 ESLint 规则通过 |
| `npm run test:coverage` | 194 项通过，0 项失败。后端与核心引擎测试行覆盖率 97.01%，分支 92.86%，函数 97.89%，前端不计入该分母 |
| `npm run test:eval` | 73 项通过。50 项早期问答和护栏测试，21 项账号课堂问答与工具测试，另两项各枚举 56 条策略输入。[三批问句与抽测结果](../../tests/eval/问答复核.md) |
| `npm run test:e2e` | 34 项通过。E2E-13 至 34 覆盖账号课堂、课件、回访、键盘、断网重试、投屏隐私、跨端审核、后台观察、节点流、运行记录与离线导入。部分指定状态运行 axe 的 WCAG 2.0、2.1 A 和 AA 规则 |
| `npm run test:protected`、`node --test tests/system/nginx-gateway.js` | 早期机构入口 2 项、Nginx 网关 2 项均通过。当前公网入口采用 Caddy，单独联调 |
| `npm run quality:duplicates -- --threshold 0` | 在配置的 JavaScript 目录中，以至少 3 行和 40 个 token 为阈值，未检出重复块 |
| `npm audit`、[课程静态扫描器](https://github.com/bettermorn/agent-web-security/tree/14f59a63db855a3b5e3f260935690ec805a9ba7c) | 根项目锁文件审计报告 0 项。对 `code` 目录执行 `python3 scan_risky_patterns.py code --json`，规则命中 0 项。预打包课件不在该扫描范围内 |

[单元测试用例](../../tests/unit/测试用例.md)列出原有 26 项课堂核心用例、7 项运行时用例及 3 项运行分析用例，[集成测试用例](../../tests/integration/测试用例.md)列出原有 22 项平台服务用例、新增 13 项智能体服务用例及 22 项课堂浏览器路径。受控测试使用模拟时钟和可重复的模型响应。真实服务联调与用户评价分开记录。

### 运行分析页

从[课堂首页的工作原理](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#architecture)进入分析页，点“选择移点工具”，再对照自动备课与手动备课。公网检查了 320、375、768、855、1,000、1,440 像素视口，未发现页面横向溢出，选定视图的 axe 规则通过。教师用浏览器从已登录工作台导出本班 JSON，断网后打开、切换、关闭文件。统计值与服务端一致，导入期间浏览器未发出请求。错误和超大文件保留上一次有效结果。

## 智能体的实际请求

12 月 20 日在指定公网入口用合成账号联调[课堂版本 85db29d](https://github.com/LJHSTO/edu-promaic/commit/85db29d318e3cbccd0b3f084a4c10d58a606d612)。[去标识记录](media/engineering/runtime-85db29d.json)保留两次备课任务的节点与模型用量。每轮调用的输入和输出相加，计时不含教师审阅时间。

| 场景 | 实测路径 | 调用 | 用量 |
|---|---|---:|---:|
| 接受主动邀请 | 一次先询问耗时 7.96 ms，接受后检索、调用 check_point 并展示活动，耗时 2,066.18 ms | 0 次、1 次 | 0、729 tokens |
| 后台观察 | 教师退出后，一名新学生的点值误选触发备课。使用第 7 段讲解，提交开场问题。服务端记录 2,447.62 ms | 2 次 | 1,941 tokens |
| 手动选择“动手比较” | 查找课件后增加条件对比，再提交建议。浏览器约 205 ms 收到响应头，约 2,498 ms 看到结果 | 3 次 | 2,910 tokens |

公网另核对了音频实际播放、匿名投屏、375px 设备续交回访理由，以及学生读取教师运行页时收到 403。手动建议确认后只写入草稿，教师另行发布 v1.1，已开始的学生仍使用 v1.0。以上时间各取自一次请求，不能代替服务的长期分位数。

### 九课演练中发现的偏题问题

在独立进程中提供九组自编统计，轮换使用“动手比较”“厘清概念”和“换题迁移”。[两轮输出](media/engineering/planning-9-lessons.json)保留问题、引用位置、调用数和耗时。`valid` 核对原声与文字能否回查、首屏是否存在和启用对比时是否有对比数据。

第一轮 9 份提案都通过结构检查，但至少有两处偏题。“函数与表征”关注斜率和函数值，问题只问纵坐标。“复合函数求导”关注相加和相乘，问题只问漏求内层。我们为 18 类误选补充成对概念检查。自动触发时限制检索主题，问题偏离主题时可在四轮预算内重提，耗尽预算后改用课包对应问题。

第二轮 9 份均能回查，两个指定问题都提到了要区分的概念。第一轮共 27 次响应、25,956 tokens，第二轮 23 次、22,371 tokens。两轮样本不足以推断稳定的节省比例，概念词匹配仍需教师核对数学含义。复测命令为 `node scripts/verify-planning.js --online`，需事先设置已获授权的 `PROMAIC_MODEL_FILE`。该命令只发课内材料和构造的统计，最多调用 36 次。

## 12 月 20 日已登录课堂的并发测量（SQLite）

在 macOS arm64、10 个逻辑核心、16 GiB、Node.js 26.13.0 上，独立工作线程启动课堂服务，每次运行新建临时 SQLite，关闭外部模型。完成教师开班与 30 个学生账号的注册后开始计时。每 5 秒一次，同时发出 30 个学生操作，持续 600 秒。记录发送到解析响应的本机 HTTP 用时，按最近秩计算分位数。

| 测量对象 | 请求数 | P50 | P95 | P99 | 最大值 |
|---|---:|---:|---:|---:|---:|
| 全部已登录学习请求 | 3,600 | 21.335 ms | 48.812 ms | 81.951 ms | 139.215 ms |
| 其中提交预测、练习或独立答案 | 1,350 | 23.955 ms | 55.954 ms | 102.085 ms | 115.878 ms |
| 其中接受主动邀请 | 90 | 29.755 ms | 48.072 ms | 50.992 ms | 50.992 ms |
| 其中暂缓主动邀请 | 90 | 30.522 ms | 48.651 ms | 52.047 ms | 52.047 ms |

全部 3,600 次请求返回 200。首课启用一次观察，阈值为 10 名不同学生的同类误选，最终只有一份待审核提案。每节课十个账号接受邀请、十个暂缓，另十个先预测正确，第一次练习误选后继续等待。每节预置 20 个首答正确、10 个首答错误。核对全部 270 份首答、九节课的教师名单、数据库与审计签名。注册、开班、教师查询、音视频传输、外部推理与公网延迟不进入计时。

运行 `node scripts/benchmark-platform.js` 可复测。[统计文件](media/engineering/platform-benchmark-85db29d.json) · [测试脚本](../../scripts/benchmark-platform.js)。持续集成使用 `--quick` 去掉批次间等待，只核对流程和数据。

## 原有决策接口的固定资源基准

12 月 20 日在 [GitHub Actions](https://github.com/LJHSTO/edu-promaic/actions/runs/50642857448) 复跑参考负载。4 核、8 GiB 条件下，纯规则、串行 HTTP、并发 HTTP 的 P95 分别为 0.001432、0.670257、17.597731 毫秒。[完整样本](media/engineering/decision-benchmark-85db29d.json)记录了请求体、环境、原始延迟和验收条件。这组数值只对应原有决策接口，课堂服务数据见上一节。

### 12 月 19 日参考样本

[GitHub Actions 记录](https://github.com/LJHSTO/edu-promaic/actions/runs/50518168150)使用 Linux、Node.js 22.23.5，cgroup 限定 4 核与 8 GiB。纯规则和串行 HTTP 各预热 100 次后测 1,000 次，P95 分别为 0.001030 ms 和 0.783146 ms。30 个客户端每 5 秒访问一次旧版回环接口 `/api/decision/evaluate`，共 10 分钟。3,600 次均返回 200，P50 为 8.746 ms，P95 为 15.780 ms，P99 为 18.529 ms。此接口不包含登录、课件和模型。[逐次样本](media/decision-benchmark-095f1c5.json.gz)

## 公网联调与观察

12 月 19 日，用隔离班级和两个合成学生账号检查新版。一个账号保留在未开始状态。另一个账号完成原生课件、预测和误选、定位第 2 段讲解、图形检查、换数表、撤去帮助、独立首答。问答与追问返回了带课程编号的 deepseek-flash 回复。

- 教师端预览后确认给一人布置回访。学生在桌面提交结论，在 375px 窗口以同一账号接续并选择错误理由。首答仍正确，回访结果与 CSV 分列显示“正确”和“需核对”。教师备课返回带出处的回复。
- 在班级回放中，分别跳到首次询问、换方法、退出与独立答题。只改变预测，同一个练习误选得到不同决定。投屏展示新题，空白工作表和带解析的打印件各一页，都没有名单。
- 另用导数课核对 0.01、再缩小十倍以及 0.5 超出范围。程序保留最近两组实际差商，逐步重发相同请求未重复记录。跨账号不能读取这条自学记录。全程使用合成数据。
- 公开页面及模块共 34 份，与运行版本逐字节一致。原视频摘要与仓库一致，分段请求返回 206。检查完成后重新备份并校验数据库和审计签名。
- [12 月 19 日的 PR 检查](https://github.com/LJHSTO/edu-promaic/actions/runs/50518172130)通过 Ubuntu、Windows 与 Node.js 22、24 的四种组合。较早一次 Windows 快速并发预演超时，原提交重跑通过。已补充动作与耗时错误信息，仍保留 15 秒请求超时。[预检路径](../../tests/交叉测试预检.md)

### 12 月 17 日原有课堂联调

- 通过[课程入口](https://edu-foundation.ecnu.edu.cn/promaic/)注册、加入班级，选择讲解页的两侧极限条件后提问。在线回复标识为 deepseek-flash，引用定位到 GH-02-K02/slide/7，可播放对应片段。
- 在跳跃间断实验中对照 0.5 和 1，授权知点重放后返回原实验，参数保持为 1。到练习阶段，在另一浏览器以 390 像素视口登录并接续邀请，完成检查、换工具和独立作答。
- 教师刷新名单，复核回放与预演。联调时完成 2/3，独立题首答正确 2/2。班级为项目测试账号。用户反馈使用[互测表](../../tests/ProMAICagent_demo_user_test.md)另行收集。
- 上线后检查公开入口、视频分段、单独服务状态与备份。运维命令已对最新备份完成独立副本校验。[部署记录](deployment.md)

<details>
<summary>11 月原型的质量基线、重构记录与历史性能样本</summary>

2026 年 11 月 25 日 · 知点翻转课堂

质量检查覆盖课堂业务、智能体、规则引擎、演示页面和运维命令。先对既有代码完成五项重构，再对课堂智能体、机构授权、审计归档和备份恢复执行复扫。 [课程实践要求](https://github.com/bettermorn/IntelligentSWEPractice/blob/main/courseware/pages/part3develop.md#L1302-L1333) · [代码评审记录](code_review.md)

## 五项重构前后

基线为 `f2c7c28`。重构前后使用相同工具、规则、代码范围和 20 项自动用例。ESLint 错误对应本次配置检查的潜在缺陷，告警对应圈复杂度及未使用变量。jscpd 的最小重复片段为 3 行且 40 个 token。

| 指标 | 重构前 | 重构后 |
|---|---:|---:|
| ESLint 潜在缺陷报告 | 0 | 0 |
| ESLint 可维护性告警 | 8 | 0 |
| 圈复杂度超过 10 的函数 | 7 | 0 |
| 最高函数圈复杂度 | 47 | 10 |
| jscpd 重复片段与重复行比例 | 0 个，0.00% | 0 个，0.00% |
| 同口径自动测试 | 20/20 | 20/20 |

![重构前扫描结果](media/code-quality/before.png)

![重构后扫描结果](media/code-quality/after.png)

| 位置 | 重构决定 | 行为复验 |
|---|---|---|
| 离线体验 | 将路由、页面显示和控件绑定拆开。原渲染函数的圈复杂度从 47 降至入口 1 | 偏好、图形操作、线索、失败恢复、验证、教师回放与模拟发布 |
| 规则界面提示 | 将传输、响应校验和界面展示分别处理。请求函数的圈复杂度从 28 降至 10 | 失败时保留选项，连续错答提示和递进求助 |
| 作答与阶段 | 将阶段显示、练习完成和验证结果分别处理。控件与作答函数的圈复杂度分别从 16、13 降至 9、8 | 进入验证时清空线索，首次通过和重试结果分别显示 |
| HTTP 服务 | 将路由、文件读取、请求体解析和决策返回分开。路由回调的圈复杂度从 12 降至 8 | 方法、媒体类型、多字节长度上限和故障返回 |
| 决策引擎 | 集中校验输入，优先落实暂停、冷却和保护条件。决策函数的圈复杂度从 13 降至 10 | 连续错答、主动求助、预算及保护阶段 |

## 课堂智能体版本复扫

![课堂智能体版本扫描结果](media/code-quality/agent.png)

| 检查 | 结果 |
|---|---|
| 静态分析 | ESLint 10.15.0 检查 49 个文件，0 错误、0 告警。最高圈复杂度 10 |
| 重复检查 | jscpd 5.4.3 分析 25 个运行脚本、4,130 行，0 个重复片段，重复行比例 0.00% |
| 自动测试 | 102 项单元及接口测试、2 项 HTTPS 系统测试通过。Ubuntu 安装测试与 Nginx 网关测试通过 |
| 覆盖率 | Node 单元及接口测试载入的模块合计行覆盖率 94.47%、分支 90.16%。智能体编排行 97.93%、分支 93.20% |
| 浏览器 | Chrome 验证演示课堂和受保护课堂的发布、学生验证、教师回放、失联重试与角色隔离。补验窄屏导出和缺少可信时间的旧记录回放 |
| 依赖审计 | 本轮 npm 审计报告 0 项已知漏洞 |

接口测试覆盖幂等重传、迟到线索拒绝、授权导出、客户端断线和重启恢复。智能体测试验证图谱限定的主检索与补查、会话记忆、模型超时及选材回退。HTTPS 系统测试覆盖清理、轮转、启动检查点和审计容量不足。网关测试验证同源写入、两段证书校验和访问日志与签名审计的关联。 [智能体测试](../../tests/unit/learning_agent.test.js) · [HTTPS 系统测试](../../tests/system/protected-launch.test.js) · [Linux 安装测试](../../tests/system/linux-service.sh) · [Nginx 网关测试](../../tests/system/nginx-gateway.js)

## 决策接口性能

参考测量使用提交 `2fbc186`、Ubuntu 24.04、Linux 7.0.0-1020-azure x64 和 Node.js 22.23.5。基准进程的 CPU 亲和性和配额均为 4 核，内存上限为 8 GiB，交换空间为 0。纯规则和 HTTP 串行场景各预热 100 次，再记录 1,000 次。并发场景由 30 个虚拟学生每 5 秒各提交一次，共 120 轮。服务与负载发生器在同一 Node.js 进程运行，HTTP 请求走回环演示接口，使用内置决策。 [运行记录](https://github.com/LJHSTO/edu-promaic/actions/runs/45729578402) · [原始样本（JSON gzip）](media/decision-benchmark-linux.json.gz)

| 环境 | 场景 | 样本数 | P50（ms） | P95（ms） | P99（ms） | 失败数 |
|---|---|---:|---:|---:|---:|---:|
| Linux 参考环境 | 纯规则决策 | 1,000 | 0.000962 | 0.001012 | 0.001383 | 0 |
| Linux 参考环境 | HTTP 串行 | 1,000 | 0.568 | 0.852 | 1.063 | 0 |
| Linux 参考环境 | HTTP 并发 | 3,600 | 12.547 | 20.332 | 23.686 | 0 |
| Apple M5 | 纯规则决策 | 1,000 | 0.000250 | 0.000917 | 0.003958 | 0 |
| Apple M5 | HTTP 串行 | 1,000 | 0.082 | 0.148 | 0.224 | 0 |
| Apple M5 | HTTP 并发 | 3,600 | 7.893 | 9.964 | 12.550 | 0 |

Linux 纯规则 P95 低于 10 ms，HTTP 并发 P95 低于 200 ms，非预期 5xx 为 0/3,600。表中另保留 `d428f37` 在 Apple M5、10 逻辑核、16 GiB、Darwin 25.6.0 和 Node.js 26.13.0 上的结果。分位数按最近秩计算，HTTP 延迟统计采用成功响应。机构 HTTPS 和外部模型的性能随部署环境测量。 [性能需求](../requirements/nonfunctional_spec.md)

在本机运行 `node scripts/benchmark-classroom.js` 可生成逐请求样本、状态码和发起时间。参考工作流先设置并核验进程资源，再按样本数量、响应结果和延迟判定是否达标。 [基准工作流](../../.github/workflows/decision-benchmark.yml) · [测量脚本](../../scripts/benchmark-classroom.js)

## 复验

安装锁定依赖并执行以下检查。GitHub Actions 在 Linux 和 Windows 上运行 Node.js 22 和 24 的矩阵。Linux 任务运行 HTTPS 系统测试，Node.js 22 任务同时验证 systemd 安装和 Nginx 网关。

```bash
npm ci --ignore-scripts
npm run check
npm run lint
npm test
npm run test:protected
npm run quality:duplicates -- --threshold 0
npm audit --audit-level=high
```

环境备有 Nginx 和 OpenSSL 时，可运行 `node --test tests/system/nginx-gateway.js` 复验网关。运行 `node --test --experimental-test-coverage tests/unit/*.test.js tests/integration/*.test.js` 可复现覆盖率。 [启动与流程](../../README.md#试一遍学习流程)

</details>
