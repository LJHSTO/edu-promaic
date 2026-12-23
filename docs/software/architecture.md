# 知点的工程架构

知点服务于微积分翻转课堂。学生在 OpenMAIC 课件里操作，遇到疑点时可以接受或纠正知点的判断。教师提前指定值得留意的误选人数，学生预习期间出现相应信号，系统会准备一份带出处的教案。教师可以检查建议、修改草稿，再决定是否发布。

[交互架构](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#architecture) · [节点时间轴](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#accept) · [公网课堂](https://edu-foundation.ecnu.edu.cn/promaic/) · [运行记录样本](media/engineering/runtime-85db29d.json) · [接口说明](接口说明.md) · [OpenAPI 3.1](openapi.json) · [测试报告](code_quality.md)

## 一次课堂事件如何走完两条路径

```mermaid
flowchart TB
  H[首屏本图问题] -->|仅此页面| J[浏览器数值计算]
  A[学生工作台 · ES Modules] -->|同源请求| C[HTTPS 入口与 Caddy]
  B[教师工作台 · Fetch 读取 SSE] --> C
  M[OpenMAIC 沙箱] -->|页面、控件与读数| A
  C --> N[Node.js HTTP · 来源、会话、限流与 Zod 校验]
  N --> S[学习服务 · 版本与事件去重]
  S --> L[主动学伴 · LangGraph 条件路由]
  L -->|获准的活动| T[课包检索与数值工具]
  L -->|提交本轮结果| D[(PostgreSQL 16)]
  T --> D
  D -->|同一事务登记到期工作| O[备课队列 · 租约领取]
  O --> P[备课智能体 · LangGraph 工具循环]
  N -->|教师手动发起| P
  L --> I[模型适配器 · 配额、超时与熔断]
  P --> I
  I --> F[DeepSeek]
  P -->|提案与来源| D
  D --> R[教师审核]
  R -->|确认后写入草稿| E[课程编辑器]
  E -->|单独发布| D
```

采用模块化单体。HTTP 服务与备课处理器在同一个 Node.js 进程中运行，课程、学习状态、审核结果共用一套事务。学生的请求完成后，备课可以独立继续。模型等待期间释放数据库写事务。单机课堂的优先事项是作答与待办一致、部署可恢复、教师能追溯一次判断。

## 前后端与中间件

| 层次 | 实际模块 | 解决的具体问题 |
|---|---|---|
| 浏览器 | [工作台](../../code/frontend/platform/workspace.js)、[提交队列](../../code/frontend/platform/record.js)、[草稿](../../code/frontend/platform/drafts.js) | 原生 ES Modules 与 DOM 维护课节状态，按序提交事件。页面切换、断网重试与跨设备续学分别处理 |
| 课件 | [播放器](../../code/frontend/platform/player.js)、[课件消息核对](../../code/backend/platform/studio-events.js) | 沙箱 iframe 隔离课件脚本。父页按当前窗口接收消息，服务端再按课件清单检查参数、步骤和页码 |
| 接入 | [网关示例](../../deployment/linux/caddy-platform.example.conf)、[HTTP 服务](../../code/backend/platform/server.js) | HTTPS 入口转发到 Caddy，Caddy 在子路径分流视频与课堂请求。Node 只监听回环，检查来源、正文大小和会话 Cookie |
| 服务中间件 | [范围与路由](../../code/backend/platform/service.js)、[模型网关](../../code/backend/platform/runtime.js) | Zod 校验输入，业务服务复核身份与班级归属。每轮模型请求检查配额和并发，计时并记录服务商报告的用量 |
| 编排 | [学习图](../../code/core_engine/tutor/coach.js)、[备课图](../../code/core_engine/tutor/lesson-agent.js) | LangGraph JS 1.7.5 管理条件分支与循环。LangChain Core 1.5.1 封装课内检索和计算工具，原生函数调用共用 Zod 定义 |
| 存储与任务 | [PostgreSQL 16 与 pg](../../code/backend/platform/postgres.js)、[事务](../../code/backend/platform/store.js)、[观察与待办](../../code/backend/platform/watch.js) | 连接池、事件唯一键、事务发件箱、带租约的任务领取。学习详情、提案和运行记录等字段加密 |
| 交付 | [systemd 单元](../../deployment/linux/edu-promaic-platform.service)、[管理脚本](../../deployment/linux/platform-admin.sh) | 受限进程、独立凭据、在线备份、审计校验。版本目录与数据目录分离 |

[锁文件](../../package-lock.json)固定依赖版本。公网运行 Node.js 24。模型配置只在服务端读取，浏览器只接触当前账号能看到的课件与业务结果。

### 三个入口的计算边界

- [问问这张图](../../code/frontend/platform/figure-question.js)调用[本地图形计算](../../code/core_engine/learning_agent/figure.js)，读取实心点和当前采样精度。问题、答案不上传、不写历史。移动点后计算会随当前状态更新。
- 登录后，浏览器把课件事件、题目选择和用户偏好交给学习图。服务端确认任务、课节版本和独立作答阶段。判断是否邀请不依赖模型可用性。
- 教师离线期间，已授权的观察仍能触发工作。12 月 23 日的[公网合成班](media/engineering/pg-model-17aaf95.json)中，模型先查原声，再调用条件预演，最后提案。实际走了三轮。其他任务可提前结束，次数由可用证据和预算共同决定。

### 作答如何触发后台工作

[提交事件](../../code/backend/platform/study.js)先读状态并运行决策。提交前重新核对账号、版本与课程，在同一 PostgreSQL 事务写入事件回执、学习记录、运行轨迹、观察证据及到期待办。重复事件只记一次，收尾失败会回滚整个事务。处理器以 `FOR UPDATE SKIP LOCKED` 领取待办，提交后才请求模型。租约过期可重领，写提案前要重新确认授权。用 [PG-03 至 PG-07](../../tests/postgres/classroom.test.js)复现重传、抢占、并行编辑与回滚。详见[数据库设计和恢复](PostgreSQL.md)。

## 学习端采用事件驱动的状态图

学生每次提交后先判断这一步能否提供帮助。独立题直接进入判分与复习安排。练习阶段检查学生偏好、同类误选、近期帮助和跨轮摘要。线索不足时结束本次判断，学生可以继续试。预习时同一题最多发起两次主动提醒，常规冷却 60 秒。主动求助与主动邀请分别计数。

![学生接受邀请后的实际节点与可用分支](media/engineering/live-tutor-graph.png)

一次联调的前后四条记录通过同一次帮助的编号关联。蓝色路径来自实际执行的节点，灰色路径来自编译后的状态图。每次学生动作重新进入服务，等待学生期间不占用推理连接。

| 事件 | 这次执行的决定 | 记录耗时 | 模型请求 |
|---|---|---:|---:|
| 图形预测选 5，算式练习选 4 | 两次选择指向点值，先询问 | 7.96 ms | 0 |
| 学生接受 | 检索课包，选择 `check_point` 和观察提示，生成移点活动 | 2,066.18 ms | 1 |
| 小检查仍选跟着移动 | 换成两行数表 | 5.51 ms | 0 |
| 指出只有中间一列变化 | 收起引导，回到原题 | 4.73 ms | 0 |

这四步的计时是服务端的单次样本。学生可以暂缓、纠正判断或暂停本题。教师在“智能体运行”里切换同一次帮助的步骤，还可以对照三种介入时机。对照复用原观察值，调用同一个决策函数，保留原有授权和冷却条件。

[原始邀请](media/engineering/live-invite.png) · [两节点邀请路径](media/engineering/live-invite-graph.png) · [时机对照](media/engineering/live-policy.png) · [介入策略实现](../../code/core_engine/learning_agent/diagnosis.js)

## 教师端采用有上限的工具调用循环

教师可以手动备课，也可以预先授权观察一次。观察按课节统计授权之后的首轮练习。同一个人在同一类疑点上只计一次。教师可选本地课包或另行允许后台推理，授权最长七天，触发一次后结束。

```mermaid
sequenceDiagram
  participant S as 学生
  participant D as PostgreSQL
  participant W as 备课处理器
  participant A as 工具循环
  participant T as 教师
  T->>D: 选择课节、人数和在线权限
  S->>D: 同一事务写入作答、运行记录和达到阈值的待办
  D-->>S: 返回练习结果
  W->>D: 按条件更新领取租约
  W->>A: 复查权限，提供汇总和本课目标
  loop 最多四轮
    A->>A: 选择工具，校验参数，执行并读取结果
  end
  A->>D: 再查授权，保存提案并结束本次观察
  T->>D: 比对草稿与班情版本，决定采纳或放弃
  T->>D: 在课程编辑器单独确认发布
```

**待办如何恢复。** 学生的作答和 `plan_outbox` 记录使用同一事务，任何一项写入失败都回滚。处理器每 1.5 秒检查一次，按可领取时间更新行并生成 45 秒租约。进程中断后可重新领取。提案与观察用相同的任务编号关联，提交前重验租约，成功后同一事务删除观察及关联计数。正常处理失败会退避重试。租约过期时可能再次请求模型，系统对提案落库去重。

**模型怎样使用工具。** 采用 [DeepSeek 原生 Function Calling](https://api-docs.deepseek.com/guides/tool_calls/)。可调用动作随状态变化。每轮只接受一个调用，参数按同一份 Zod 定义核验。执行后用原 `tool_call_id` 回传工具结果。模型根据已查到的材料决定下一步。教师侧的发布接口不属于工具集。

| 工具 | 服务端执行 | 下一步可以做什么 |
|---|---|---|
| `search_openmaic` | 在本课讲解中按中文双字词组和 BM25 分数取前三段。自动任务锁定实际触发的疑点 | 选择引用，从对应课件页或同一知识点的实验、关系图开讲 |
| `preview_conditions` | 用教学控件的计算规则返回前后两行读数，标出变化项或不变量 | 根据真实结果决定如何提问。“动手比较”要求先执行这一步 |
| `propose_lesson` | 只允许引用已返回的片段。校验起始页、问题格式、观察主题和活动开关 | 合格后进入待审核。问题偏题或格式不合要求时，在剩余轮次内重提 |

两次公网联调走了不同的路径。一次自动观察选中第 7 段原声，直接提交开场问题。教师手动选择“动手比较”时多做了一次计算，起始页换成拖动实验。教师可听原声、检查表格、放弃建议或写入草稿。

![自动备课的两轮工具调用](media/engineering/live-plan-graph.png)

[两轮备课界面](media/engineering/live-plan.png) · [三轮备课对照](media/engineering/campus-loop.png) · [手动建议与引用](media/engineering/campus-proposal.png)

## 记忆、权限和恢复

- **本轮上下文**保存在加密学习记录中，包括当前题、操作、帮助次数和小检查。问答最多带入本题最近四条对话。模型分类只保留判断结果，教师端不显示原话。
- **跨轮记忆**来自独立作答、回访结果和先修课摘要。学生可以关闭跨课记忆，也可以按课节删除自己的自学记录。教师备课只使用汇总、课程材料与教学目标。
- **课程版本**独立保存已发布内容和草稿。提交编辑时比较发布修订号与草稿版本。审核还核对班情摘要。重复审核不重复写入，旧页面冲突返回 409，已经开始的学习保留原版。
- **短期运行记录**只保留本班指定课节的追踪字段。页面显示近 30 天最新 100 条。运行记录与提案由周期清理任务移除，长期学习记录和审计记录分开管理。
- **流式与故障处理**用带请求体的 Fetch 读取 SSE 节点事件。单次推理超时 12 秒，备课整轮推理预算 18 秒。连续三次上游传输故障或超时后，单进程熔断 30 秒，恢复时放行一个探测请求。失败时仍可用课内材料。学生或教师主动停止时不提交迟到结果。

教师查看“智能体运行”可导出当前窗口内的决策、工具、候选材料编号和模型用量。服务端记录请求编号和耗时，保留模型选择的动作，排查时无需调取学生私聊或模型思维过程。

## 教师如何独立核对一次调用

从首屏“智能体工作原理”进入[运行分析](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#invite)。页面自带的七条样本取自两个测试班。[样本构建脚本](../../scripts/trace-samples.js)只读取仓库里的去标识联调文件。公开页面不会向教师端请求班级记录。

教师在“智能体运行”导出本班数据后，点“分析导出文件”即可在本机打开。每份文件限 1 MB，最多 100 条记录。[解析器](../../code/frontend/platform/trace-reader.js)只保留节点、时机、调用和来源等必要字段，按照节点开始时间和时长绘制[时间轴](../../code/frontend/platform/trace-view.js)，按实际发起的推理请求求和。缺失的用量标为未报告或部分。关闭文件、离开页面或刷新都会清除已解析内容。

分析页以 `connect-src 'none'` 禁止脚本连接数据服务。教师端导出仍然要核对任课权限。对统计值有疑问时，可先用[公开记录](media/engineering/runtime-85db29d.json)比对。原始九条记录重算后，P95 为 2,447.62 ms，五次推理共 4,652 tokens。七条精选记录还包含另一班的手动备课，统计范围不同。

## 选型与适用范围

学生端采用[条件工作流](https://docs.langchain.com/oss/javascript/langgraph/workflows-agents)，把是否允许介入、判分和冷却交给可测试的规则。教师端有多个有效教学方案，允许模型根据观察结果选择是否追加工具。教师在业务层审批写入，审批期间状态留在数据库里。两张图共享推理网关、工具校验和事件记录。

九个课节对应 35 份不同的 OpenMAIC 资源和 72 段讲解。学生侧优先结合当前页、概念标签与一跳先修课做词项检索。教师侧按原声音轨切分，BM25 的文档集合只取本课。现有工具都在应用内部，直接用函数声明和 JSON Schema 传递参数。对外课堂服务使用 [OpenAPI 契约](openapi.json)。

[HCI r43](https://github.com/LJHSTO/calculus-quest-experiment/tree/0dee278d62fcbfce9ee3480558e91ffa36d33b54)提供了课件、介入时机与学习者控制的设计参考。本项目独立管理师生账号、班级权限、课程发布、任务队列、模型额度和审计。共享范围限于授权推理服务，研究分组、受试者记录和量表不进入课堂服务。

公网部署在一台主机上，Node.js 应用进程和 PostgreSQL 服务独立运行。配额与任务状态持久化，活动请求、并发计数与熔断状态保存在应用进程内。扩展到多实例时，还需协调跨进程取消和流量控制，并验证故障接管。教师可在[安全与部署文档](security.md)中核对当前措施与教育网正式验收条件。
