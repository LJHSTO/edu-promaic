# 知点 Edu ProMAIC 课程报告

智能软件工程实践　·　微积分翻转课堂的主动学伴　·　2026 年 12 月 27 日

[公网课堂](https://edu-foundation.ecnu.edu.cn/promaic/)　[代码仓库](https://github.com/LJHSTO/edu-promaic)　[产品介绍，2 分 20 秒](https://edu-foundation.ecnu.edu.cn/promaic/intro.mp4?v=2)　[课程报告 PDF](retrospection/知点课程总结.pdf)　[完整技术报告与参考文献](retrospection/课程总结报告.md)

[答辩 PPT](slides/知点-主动智能体课程答辩.pptx)　[投屏 PDF](slides/知点-主动智能体课程答辩.pdf)　[逐页讲稿与问答](slides/答辩讲稿.md)　[两分钟演示与离线彩排](slides/README.md)　[连续追问练习](slides/追问演练.html)

## 一道答对的题，明天还讲不讲？

知点用于大一高等数学的翻转课堂。学生在课前看课件、做练习。老师备课时先看学生交了什么，再选一道值得全班讨论的问题。

[周四一班的回访记录](../tests/lesson/pair.png)里，t ≠ 3 时 p(t) = 2t + 3，另给 p(3) = 12。学生选了极限 9，随后选的理由是“单独规定的值决定附近的趋势。”按这句理由，应该选的是 12。老师现在可以追问“你算出 9 时，用了题目的哪一行？”这份记录来自公网联调。三个测试账号入班，两人有作答，一人交齐本轮回访。

| 阶段 | 这节课发生的事 |
|---|---|
| 课前预测 | 原图 x ≠ 1 时 f(x) = x + 1，f(1) = 4。学生预测把点值挪到 5，极限也会跟着变为 5。回原图求极限时又选了 4。学生还没发问，知点[邀请核对](../tests/lesson/check.png) |
| 学生接受 | 图上移点后仍选“会跟着移动”。知点换成[前后两行读数](../tests/lesson/numbers.png)，学生指出只有中间一列变了，检查结束 |
| 独立练习 | 两次自主提问、两题练习之后，学生在关闭课内帮助的新题上[首次答对](../tests/lesson/independent.png)。老师预览名单并布置两步回访 |
| 带进课堂 | [投屏题](../tests/lesson/课堂辨析题.pdf)更换数字，保留需要核对的解释。教师可先问同桌“把 31 改成 0 呢？”如果大家能说出两侧公式不变，就继续下一题 |

[课堂作业与复验](../tests/lesson/README.md) · [1 分 53 秒录像](slides/课前到上课.mp4) · [主动时机对照](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#evidence) · [教师提案](../tests/lesson/proposal.png)

## 工程设计

系统按模块化单体部署。浏览器用原生 JavaScript 管理课堂事件，在沙箱中加载 OpenMAIC 课件。4 个单元、9 节课复用 35 份资源和 72 段原声。Caddy 分流视频与请求，Node.js 24 服务检查身份和班级权限，Zod 校验参数，PostgreSQL 16 保存轮次、版本与后台任务。

- **预习时的主动帮助**　LangGraph 状态图按事件处理一次判断。先检查帮助偏好、阶段和冷却，再比较预测与误选。这一轮系统已限定移点检查。学生同意并开启在线讲解时，模型选择引用材料和观察提示。计算和独立题判分由课堂程序执行。
- **教师主动备课**　教师开启一次观察，退出后仍按新增学生人数计数。达到阈值时，服务在作答事务里登记待办。处理器领取后可检索原声、预演条件、提交提案。模型每轮看工具结果再选下一步，最多四轮，推理总限时 18 秒。教师审核后先写草稿，发布单独确认。

[架构与节点](software/architecture.md) · [40 条接口](software/openapi.json) · [事务和恢复](software/PostgreSQL.md) · [91 秒工程实录](software/media/智能体工程实录.mp4)

### 自动备课的两种走法

12 月 20 日，教师在第一份作答后开启一次观察，授权后台备课并退出。同班另一人又选了点值，达到新增 1 人的触发条件。服务端检索原声后，模型直接[提交引用第 7 段讲解的建议](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#automatic)，两轮共 2.45 秒。

12 月 26 日另一个联调班也用新增 1 人触发。模型在检索和提案之间[多做了一次条件预演](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#prepared)，共 3 轮，服务端用时 1.80 秒。两条记录说明第二轮走了不同的路径。课堂投屏另由已完成回访选题，无需模型生成。

## 测试发现了什么？

**换一种解释试试**　同一题仍选极限 9，把理由改成“只要曲线在这一点断开，双侧极限就不存在。”旧版仍让全班讨论点值。修复后，系统按原题和打乱后的选项恢复所选解释，让学生再看这种说法能否成立。[缺陷 #44](https://github.com/LJHSTO/edu-promaic/issues/44) · [十种组合](../tests/lesson/contrast.json) · [师生回归](../tests/e2e/rehearsal.test.js)

**介入时机**　两节课分别枚举 56 条输入路径，以连续两次误选后提醒为基线。每节课有 14 条提前、12 条推迟、6 条只有基线发出提醒，其余 24 条一致。这个对照验证了策略会改变介入时机。后续研究可把邀请是否可见、学生是否选择回应、独立首答与延时回访分开观察。[逐条期望与断言](../tests/eval/timing.test.js)

**备课质量**　九课首轮提案都有出处，仍发现至少两处偏题。复合函数一例中，学生混淆相加和相乘，模型却在问有没有漏求内层。我们补充 18 类误选的概念检查，复测时这两处提案都问到了目标概念。[两轮原始提案](software/media/engineering/planning-9-lessons.json)

**交叉测试**　[TanTeam 原表](https://github.com/Cloudlove93/SkillStudio/blob/f5e205c1166505d9f2243725545657d3eaa833ff/tests/Edu-ProMAIC_agent_demo_user_test/%E7%94%A8%E6%88%B7%E6%B5%8B%E8%AF%95%E8%A1%A8-%E5%AD%A6%E7%94%9F%E7%89%88.md)为 21 项通过、12 项部分通过，推荐分 8/10。开发组修复了分屏遮挡、长输入截断和只提问就计入学习进度等问题。[缺陷 #41](https://github.com/LJHSTO/edu-promaic/issues/41) · [合并记录 #42](https://github.com/LJHSTO/edu-promaic/pull/42) · [12 项复验和 29 张截图](../tests/TanTeam互测整改.md) · [本组测试 SkillStudio 的报告与自评](../tests/SkillStudioagent_demo_user_test.md)

**运行质量**　12 月 27 日通过 223 项单元与集成测试、73 项专项评测、47 项浏览器测试、9 项数据库测试和 2 项受保护入口测试。在 PostgreSQL 上复跑的 33 项浏览器测试包含在 47 项内。关闭外部模型后，30 个已登录的合成账号在本机同步操作九课，10 分钟完成 3,600 次请求，全部成功，P95 为 52.564 毫秒。[本次记录](../tests/lesson/verification.json) · [测量条件与上轮对照](software/code_quality.md)

## 交付状态与课程对应关系

公网测试站使用 [9068bf1](https://github.com/LJHSTO/edu-promaic/commit/9068bf177bfd3310367b12aa1741b9137971557f)。12 月 27 日复核应用就绪、原班级作答、提案、51 个公开资源与视频分段。恢复演练核对 20 张表和审计记录。12 月 31 日计划再核对可用性和跨设备接续。外组尚未重评，正式等级保护测评和校园准入由学校组织。[应用侧核验范围](software/等保三级软件整改与复验.md)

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
