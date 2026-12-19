# 知点质量与性能记录

## 2026 年 12 月 19 日回归

[课堂运行版本 095f1c5](https://github.com/LJHSTO/edu-promaic/commit/095f1c59151998245308b84f7b8033373aa9a2e3) · [自动检查](https://github.com/LJHSTO/edu-promaic/pull/21/checks) · [缺陷复验](code_review.md)

| 执行命令 | 结果与范围 |
|---|---|
| `npm run check`、`npm run lint` | JavaScript 语法和配置的 ESLint 规则通过 |
| `npm run test:coverage` | 171 项通过，0 项失败。后端与核心引擎测试行覆盖率 96.78%，分支 92.41%，函数 97.73%，前端不计入该分母 |
| `npm run test:eval` | 73 项通过。50 项早期问答和护栏测试，21 项账号课堂问答与工具测试，另两项各枚举 56 条策略输入。[三批问句与抽测结果](../../tests/eval/问答复核.md) |
| `npm run test:e2e` | 29 项通过。E2E-13 至 29 覆盖账号课堂、课件、键盘、跨设备回访、投屏隐私、模拟断网与记录表。部分指定状态运行 axe 的 WCAG 2.0、2.1 A 和 AA 规则 |
| `npm run test:protected`、`node --test tests/system/nginx-gateway.js` | 早期机构入口 2 项、Nginx 网关 2 项均通过。当前公网入口采用 Caddy，单独联调 |
| `npm run quality:duplicates -- --threshold 0` | 在配置的 JavaScript 目录中，以至少 3 行和 40 个 token 为阈值，未检出重复块 |
| `npm audit`、[课程静态扫描器](https://github.com/bettermorn/agent-web-security/tree/14f59a63db855a3b5e3f260935690ec805a9ba7c) | 根项目锁文件审计报告 0 项。对 `code` 目录执行 `python3 scan_risky_patterns.py code --json`，规则命中 0 项。预打包课件不在该扫描范围内 |

[单元测试用例](../../tests/unit/测试用例.md)列出 26 项课堂核心用例，[集成测试用例](../../tests/integration/测试用例.md)列出 22 项平台服务用例及 17 项浏览器路径。受控测试使用模拟时钟和可重复的模型响应。真实服务联调与用户评价分开记录。

## 已登录课堂的并发测量

在 macOS arm64、10 个逻辑核心、16 GiB、Node.js 26.13.0 上，独立工作线程启动课堂服务，每次运行新建临时 SQLite，关闭外部模型。完成教师开班与 30 个学生账号的注册后开始计时。每 5 秒一次，同时发出 30 个学生操作，持续 600 秒。记录发送到解析响应的本机 HTTP 用时，按最近秩计算分位数。

| 测量对象 | 请求数 | P50 | P95 | P99 | 最大值 |
|---|---:|---:|---:|---:|---:|
| 全部已登录学习请求 | 3,600 | 23.612 ms | 46.093 ms | 60.824 ms | 119.247 ms |
| 其中提交预测、练习或独立答案 | 1,350 | 27.925 ms | 52.602 ms | 95.500 ms | 119.247 ms |
| 其中接受主动邀请 | 90 | 31.093 ms | 47.786 ms | 50.122 ms | 50.122 ms |
| 其中暂缓主动邀请 | 90 | 32.367 ms | 47.961 ms | 50.742 ms | 50.742 ms |

全部 3,600 次请求返回 200。每节课十个账号接受邀请、十个暂缓，另十个先预测正确，第一次练习误选后继续等待。每节预置 20 个首答正确、10 个首答错误。核对全部 270 份首答、九节课的教师名单、数据库与审计签名。注册、开班、教师查询、音视频传输、外部推理与公网延迟不进入计时。

运行 `node scripts/benchmark-platform.js` 可复测。[统计文件](media/platform-benchmark-095f1c5.json) · [测试脚本](../../scripts/benchmark-platform.js)。持续集成使用 `--quick` 去掉批次间等待，只核对流程和数据。

## 原有决策接口的固定资源基准

[GitHub Actions 记录](https://github.com/LJHSTO/edu-promaic/actions/runs/50518168150)使用 Linux、Node.js 22.23.5，cgroup 限定 4 核与 8 GiB。纯规则和串行 HTTP 各预热 100 次后测 1,000 次，P95 分别为 0.001030 ms 和 0.783146 ms。30 个客户端每 5 秒访问一次旧版回环接口 `/api/decision/evaluate`，共 10 分钟。3,600 次均返回 200，P50 为 8.746 ms，P95 为 15.780 ms，P99 为 18.529 ms。此接口不包含登录、课件和模型。[逐次样本](media/decision-benchmark-095f1c5.json.gz)

## 公网联调与观察

12 月 19 日，用隔离班级和两个合成学生账号检查新版。一个账号保留在未开始状态。另一个账号完成原生课件、预测和误选、定位第 2 段讲解、图形检查、换数表、撤去帮助、独立首答。问答与追问返回了带课程编号的 deepseek-flash 回复。

- 教师端预览后确认给一人布置回访。学生在桌面提交结论，在 375px 窗口以同一账号接续并选择错误理由。首答仍正确，回访结果与 CSV 分列显示“正确”和“需核对”。教师备课返回带出处的回复。
- 在班级回放中，分别跳到首次询问、换方法、退出与独立答题。只改变预测，同一个练习误选得到不同决定。投屏展示新题，空白工作表和带解析的打印件各一页，都没有名单。
- 另用导数课核对 0.01、再缩小十倍以及 0.5 超出范围。程序保留最近两组实际差商，逐步重发相同请求未重复记录。跨账号不能读取这条自学记录。全程使用合成数据。
- 公开页面及模块共 34 份，与运行版本逐字节一致。原视频摘要与仓库一致，分段请求返回 206。检查完成后重新备份并校验数据库和审计签名。
- [最新运行版本的 PR 检查](https://github.com/LJHSTO/edu-promaic/actions/runs/50518172130)通过 Ubuntu、Windows 与 Node.js 22、24 的四种组合。较早一次 Windows 快速并发预演超时，原提交重跑通过。已补充动作与耗时错误信息，仍保留 15 秒请求超时。[预检路径](../../tests/交叉测试预检.md)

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
