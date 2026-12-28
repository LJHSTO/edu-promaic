# 知点 Edu ProMAIC 课程报告

智能软件工程实践　·　大一微积分课前实验　·　2026 年 12 月 28 日

[公网课堂](https://edu-foundation.ecnu.edu.cn/promaic/) · [代码仓库](https://github.com/LJHSTO/edu-promaic) · [产品介绍，2 分 20 秒](https://edu-foundation.ecnu.edu.cn/promaic/intro.mp4?v=2) · [交叉测试表](https://edu-foundation.ecnu.edu.cn/promaic/check.html)

[12 月 27 日课程总结 PDF](retrospection/知点课程总结.pdf) · [报告正文与二维码](retrospection/课程总结报告.md) · [答辩 PPT](slides/知点-主动智能体课程答辩.pptx) · [答辩讲稿](slides/答辩讲稿.pdf) · [分秒操作表](slides/README.md) · [评审追问](slides/答辩评审.md)

## 学生算对了，为什么还会收到邀请？

大一学生在预习链式法则。请他找一组数，能给同桌看出漏乘内层导数的后果。内层是 kx，外层是平方。保留默认的 k = 1，把 x 调到 1.5 和 2，图上显示的导数是 3 和 4。即使忘记乘最后的 k，两次结果都一样。

知点等学生停手后发出邀请。学生接下来的选择决定了方案。

| 学生动作 | 系统重新算出的结果 | 可核对的凭据 |
|---|---|---|
| 接受邀请 | 保留 x = 2，改变 k 即可 | [出现邀请](../tests/investigation/images/invitation-card.png) · [一步建议](../tests/investigation/images/plan-one.png) |
| 自己把 x 改为 0 | 此时只改 k，结果一直是 0。只改 x，k 又始终是 1。按每步只改一个量的教学约束，需要两步 | [现场改数](../tests/investigation/images/plan-two.png) · [试算范围](../tests/investigation/images/two-grid.png) |
| 自己提交 k = 3、x = 1 | 外层导数 6，复合导数 18，知点结束引导 | [学生完成](../tests/investigation/images/final-scene.png) · [手机继续](../tests/investigation/images/phone-found.png) |
| 另起一轮，保持 x = 1，把 k 改成 1.5 和 2 | 两次记录已经排除另外三种算法，系统没有发出邀请 | [保持安静](../tests/investigation/images/quiet.png) |

**12 月 28 日双组投影。** 让两组都依次试 x = 1.5、2。k 为 2 时知点安静，k 为 1 时两种算法仍相符。打开判断表可看到每次允许的工具。联机录像先试 P0 和 P1，再采用 P0。当天公网复验在第二轮便采用 P0。[100 秒实录](slides/双组投影实录.mp4) · [两次操作回执](../tests/investigation/projection/README.md)

[12 月 27 日文字猜想与复验](slides/主动实验实录.mp4) · [自选数值复算](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#experiment) · [公网六次复验](../tests/investigation/public.json)

## 智能体做了哪些决定？

**谁先发起。** 系统从课件事件读取成组参数，按课件显示精度保留仍然相符的算法。学生可以选择先问、直接给、手动或暂停，可以更改证据组数、提醒间隔和操作范围。进入独立题后关闭实验帮助。

**怎样出实验。** 以当前画面为起点，先找能区分算法的一步操作。比较候选时，先让最大的一组相同预测尽可能小，再比较移动代价等条件。一步都无效时再查两步。学生重选参数、改变目标或撤回权限，先前的建议会被重新检查。割线实验换成区间和目标点，复用同一套选路流程。

**模型能做什么。** 启用在线功能后，学生的文字猜想可以转成可核对的算式，确认后再计算。LangGraph 按实际试算结果开放工具，模型最多预演两条路线，只能提交试过的编号。系统先发起时还可以暂缓。数值由课内计算器核验。

[设计和取舍](software/主动实验智能体.md) · [架构](software/architecture.md) · [接口](software/openapi.json) · [PostgreSQL 事务](software/PostgreSQL.md) · [课件与授权](software/课程设计.md)

## 怎样检验这次重做

- [新旧版本](../tests/investigation/paired.json)按三条学生操作和四种偏好配成 12 组。默认先问时，旧版三次都邀请，新版分别给出一步、两步和保持安静。
- [独立核对](../tests/investigation/README.md)固定“只算外层导数”的猜想，专用代数条件和课堂规划器对 6,049 个位置的介入判断完全一致。换成 61 类算式的 121 条特选输入，沿用旧条件判对 69 条，通用一步搜索和当前规划器均为 121 条。前一组才有必须两步的情形。
- [给所有人一组固定的反例](../tests/investigation/shortcuts.json)也能区分课件允许的 60 类非等价猜想。要求从学生的画面出发时，每个量只试整数 1 和 2，3,705 种组合的最短步数也能打平。只准改 x 时，课堂会选近处可用的整数，最远移动从 80 格降到 40 格。[具体例子](../tests/investigation/shortcuts/near.png)
- [真实推理](../tests/investigation/online.json)中，已找到反例的路径没有请求模型。另三条分别请求 3、3 和 4 次。一次选路采用了不便口算的小数，默认演示保留课内计算。合成输入检验程序行为，尚无学生成绩变化数据。

## 完整课堂与交叉测试

平台共四个单元、九节课，含 35 项 OpenMAIC 资源与 72 段讲解。两节课使用新实验机制。原有的[练习提醒](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#evidence)、[后台备课](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#prepared)、[课堂投屏](../tests/lesson/README.md)及[备课实录](software/media/智能体工程实录.mp4)各有独立的操作记录。

**交叉测试**　[TanTeam 原表](https://github.com/Cloudlove93/SkillStudio/blob/f5e205c1166505d9f2243725545657d3eaa833ff/tests/Edu-ProMAIC_agent_demo_user_test/%E7%94%A8%E6%88%B7%E6%B5%8B%E8%AF%95%E8%A1%A8-%E5%AD%A6%E7%94%9F%E7%89%88.md)为 21 项通过、12 项部分通过，推荐分 8/10。开发组修复了分屏遮挡、长输入截断和只提问就计入学习进度等问题。[缺陷 #41](https://github.com/LJHSTO/edu-promaic/issues/41) · [合并记录 #42](https://github.com/LJHSTO/edu-promaic/pull/42) · [12 项复验和 29 张截图](../tests/TanTeam互测整改.md) · [本组测试 SkillStudio 的报告与自评](../tests/SkillStudioagent_demo_user_test.md)

**运行质量。** [12 月 28 日的联机与课内复验](../tests/investigation/projection/README.md)新增 3 项投影用例，56 项浏览器回归通过。更新前的[12 月 27 日记录](../tests/investigation/verification.json)包括单元和集成 241 项、专项 75 项、浏览器 53 项、数据库 10 项、受保护入口 2 项。PostgreSQL 环境另重跑 33 个浏览器案例。30 个合成账号在本机快速回归发出 3,600 次常规课堂请求，均成功，P95 为 281.491 毫秒。该轮关闭推理并与浏览器回归同时运行。[测量条件与历史轮次](software/code_quality.md)

## 交付与课程对应关系

公网运行[签名版本 0c0fa56](https://github.com/LJHSTO/edu-promaic/commit/0c0fa566f8249ed5fcfccc8259fc3792da995221)。已复核就绪、视频分段、60 项公开资源、重进课堂和原图副本。备份在隔离库恢复，核对 20 张表及审计记录。外组尚未重评，校方准入与正式等级保护测评仍待组织。[应用侧核查](software/等保三级软件整改与复验.md) · [12 月 24 日组内验收 PDF](retrospection/知点公网复验与安全整改.pdf)

| 教学阶段 | 可检查的工程材料 |
|---|---|
| 第 1–3 周　问题与需求 | [问题定义](requirements/problem_definition.md) · [功能](requirements/functional_spec.md) · [非功能](requirements/nonfunctional_spec.md) · [用户故事](requirements/user_stories.md) · [原型](software/prototype/) |
| 第 4–6 周　技术与管理 | [技术调研](algorithm/research.md) · [沟通计划](mgmt/communication_mgmt_plan.md) · [风险计划](mgmt/risk_mgmt_plan.md) · [技术架构](software/architecture.md) |
| 第 7–10 周　实现与评审 | [前端](../code/frontend/) · [后端](../code/backend/) · [核心引擎](../code/core_engine/) · [质量](software/code_quality.md) · [评审](software/code_review.md) |
| 第 11–13 周　测试与改错 | [单元用例](tests/unit/README.md) · [集成与端到端用例](tests/integration/README.md) · [缺陷记录](mgmt/议题落实记录.md) · [交叉测试](../tests/TanTeam互测整改.md) |
| 第 14–17 周　发布与答辩 | [部署及恢复](software/deployment.md) · [项目复盘](retrospection/README.md) · [汇报材料](slides/README.md) |

## 参考文献与课程依据

1. [智能软件工程实践课程大纲](https://github.com/bettermorn/IntelligentSWEPractice#课程大纲)、[答辩评分表](https://github.com/bettermorn/IntelligentSWEPractice/blob/main/Assessment.md#作品答辩评分表)、[项目仓库结构](https://bettermorn.github.io/IntelligentSWEPractice/courseware/294)。
2. [测试用例](https://bettermorn.github.io/IntelligentSWEPractice/courseware/198)、[交叉测试](https://bettermorn.github.io/IntelligentSWEPractice/courseware/209)、[部署](https://bettermorn.github.io/IntelligentSWEPractice/courseware/212)。
3. [OpenMAIC](https://github.com/THU-MAIC/OpenMAIC) 与 [OpenStax, Calculus Volume 1, §2.2](https://openstax.org/books/calculus-volume-1/pages/2-2-the-limit-of-a-function)。
4. [LangGraph Graph API](https://docs.langchain.com/oss/javascript/langgraph/graph-api)、[DeepSeek 工具调用](https://api-docs.deepseek.com/guides/tool_calls/)与 [PostgreSQL 16 显式锁](https://www.postgresql.org/docs/16/explicit-locking.html)。
5. [课程安全要求与标准原文索引](retrospection/课程总结报告.md#参考资料) · [课件许可与来源](../data/course-packs/openmaic/NOTICE.txt)。
6. [Indiana University · Just-in-Time Teaching](https://toolfinder.iu.edu/stories/just-in-time-teaching-using-the-web-to-engage-students-in-the-classroom) · [两层选择题的结构与理由选项（第 3 页）](https://files.eric.ed.gov/fulltext/EJ1448695.pdf#page=3)。
7. [Yao 等，ReAct](https://arxiv.org/abs/2210.03629) · [LangGraph 工作流和智能体](https://docs.langchain.com/oss/javascript/langgraph/workflows-agents) · [Calculus Quest 教学资源版本](https://github.com/LJHSTO/calculus-quest-experiment/tree/0dee278d62fcbfce9ee3480558e91ffa36d33b54)。
