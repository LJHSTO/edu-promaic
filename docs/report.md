# 知点 Edu ProMAIC 课程报告

智能软件工程实践　·　微积分翻转课堂的主动智能体　·　2026 年 12 月 26 日

[公网课堂](https://edu-foundation.ecnu.edu.cn/promaic/)　[代码仓库](https://github.com/LJHSTO/edu-promaic)　[产品介绍，2 分 20 秒](https://edu-foundation.ecnu.edu.cn/promaic/intro.mp4?v=2)　[课程报告 PDF](retrospection/知点课程总结.pdf)　[完整技术报告与参考文献](retrospection/课程总结报告.md)

[答辩 PPT](slides/知点-主动智能体课程答辩.pptx)　[投屏 PDF](slides/知点-主动智能体课程答辩.pdf)　[逐页讲稿与问答](slides/答辩讲稿.md)　[两分钟演示与离线彩排](slides/README.md)

## 学生没有提问，何时值得提醒？

微积分课前预习时，学生看到实心点的高度是 4，就选了 4 作为极限。仅凭一次误选，很难判断他是看错了，还是一直把点值当极限。知点先让学生预测移动实心点后的变化，再把预测和原题放在一起判断。

| 学生的两步操作 | 课堂的下一步 |
|---|---|
| 预测极限跟着点值变成 5，回原图选 4 | 两次判断指向同一个疑点。知点展示依据，先问学生愿不愿意核对 |
| 预测极限仍是 2，回原图也选 4 | 默认先等。学生查资料或写笔记时，暂停累计自查时间 |
| 接受移点检查，仍认为两侧会变 | 改用两行数表。学生指出只有中间一列变化，引导收起，原题交回学生 |

学生可以更正、暂缓和拒绝。独立检查换一道题，单独保存首次作答。课后回访分开收集结论和理由，教师可用新参数组织讨论。[实际操作录像](software/media/答辩操作实录.mp4) · [运行记录](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#invite)

## 工程设计

系统按模块化单体部署。浏览器用原生 JavaScript 管理课堂事件，在沙箱中加载 OpenMAIC 课件。4 个单元、9 节课复用 35 份资源和 72 段原声。Caddy 分流视频与请求，Node.js 24 服务检查身份和班级权限，Zod 校验参数，PostgreSQL 16 保存轮次、版本与后台任务。

- **学生主动陪练**　LangGraph 状态图按事件处理一次判断。先检查帮助偏好、阶段和冷却，再比较预测与误选。在线讲解获授权后，模型可通过函数调用选择课内工具。计算和独立题判分由课堂程序执行。
- **教师主动备课**　教师开启一次观察，退出后仍按新增学生人数计数。达到阈值时，服务在作答事务里登记待办。处理器领取后可检索原声、预演条件、提交提案。模型每轮看工具结果再选下一步，最多四轮，推理总限时 18 秒。教师审核后先写草稿，发布单独确认。

[架构与节点](software/architecture.md) · [40 条接口](software/openapi.json) · [事务和恢复](software/PostgreSQL.md) · [91 秒工程实录](software/media/智能体工程实录.mp4)

12 月 26 日，公网答辩班中两名学生先做出不同预测，随后练习均选 4。一人先自查，一人收到邀请。学生接受后，系统用 687.01 毫秒执行一次包含模型选择的请求。教师开启观察并退出后，第三名学生达到触发条件。自动备课走了三轮，服务端用时 1,801.41 毫秒，提案引用例题第 2 段原声。[原始运行数据](software/media/engineering/20261226/public-runtime.json) · [复算对照](software/media/engineering/20261226/compare.png) · [待审建议](software/media/engineering/20261226/auto.png)

## 测试发现了什么？

**主动时机。** 两节课分别枚举 56 条输入路径，以连续两次误选后提醒为基线。每节课有 14 条提前、12 条推迟、6 条只有基线发出提醒，其余 24 条一致。这个对照验证了策略会改变介入时机。后续研究可把邀请是否可见、学生是否选择回应、独立首答与延时回访分开观察。[逐条期望与断言](../tests/eval/timing.test.js)

**工具选择。** 九课首轮提案都有出处，仍发现至少两处偏题。复合函数一例中，学生混淆相加和相乘，模型却在问有没有漏求内层。我们补充 18 类误选的概念检查，复测时这两处提案都问到了目标概念。[两轮原始提案](software/media/engineering/planning-9-lessons.json)

**交叉测试。** [TanTeam 原表](https://github.com/Cloudlove93/SkillStudio/blob/f5e205c1166505d9f2243725545657d3eaa833ff/tests/Edu-ProMAIC_agent_demo_user_test/%E7%94%A8%E6%88%B7%E6%B5%8B%E8%AF%95%E8%A1%A8-%E5%AD%A6%E7%94%9F%E7%89%88.md)为 21 项通过、12 项部分通过，推荐分 8/10。开发组修复了分屏遮挡、长输入截断和只提问就计入学习进度等问题。[缺陷 #41](https://github.com/LJHSTO/edu-promaic/issues/41) · [合并记录 #42](https://github.com/LJHSTO/edu-promaic/pull/42) · [12 项复验和 29 张截图](../tests/TanTeam互测整改.md) · [本组测试 SkillStudio 的报告与自评](../tests/SkillStudioagent_demo_user_test.md)

**运行质量。** 12 月 26 日通过 220 项单元与集成测试、73 项专项评测、46 项浏览器测试、9 项数据库测试和 2 项受保护入口测试。在 PostgreSQL 上复跑的 33 项浏览器测试已包含在 46 项内。关闭外部模型后，30 个已登录的合成账号在本机同步操作九课，10 分钟完成 3,600 次请求，全部成功，P95 为 46.408 毫秒。[本次记录](software/media/engineering/20261226/verification.json) · [测量条件](software/code_quality.md)

## 交付状态与课程对应关系

公网使用[修订版 081ac20](https://github.com/LJHSTO/edu-promaic/commit/081ac20e9787cd32c699816c04b1e24210402d20)。12 月 26 日复核就绪状态、师生账号、备课建议、51 个公开资源和视频分段播放。12 月 31 日计划再检查可用性和跨设备接续。外组尚未重评，正式等级保护测评和校园准入由学校组织。[应用侧核验范围](software/等保三级软件整改与复验.md)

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
