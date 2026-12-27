# 知点课堂的安全设计与核验

## 主动实验的数据边界

个人实验和班级实验沿用已登录的学习会话。服务端按课程、阶段、控件范围、进度版本与事件编号校验提交，拒收客户端代报的导数和未预演路线。课件沙箱只把完成操作后的成组参数交给父页面。浏览器检查来源窗口和沙箱来源，不接收外部页面提供的读数。

在线选路还需本节实验的单独选择。文字猜想由学生明确提交，服务只保留通过校验的算式，原话不写入课程详情与运行轨迹。授权撤销、切页、重复事件和试算取消有独立的[集成测试](../../tests/integration/experiment.test.js)。“实验选路”分析页在浏览器内复算，展示经筛选的合成联调样例，无需读取账号记录。


[公网测试环境](https://edu-foundation.ecnu.edu.cn/promaic/)在 `/promaic/` 使用项目账号。未登录可在浏览器里提问当前函数图，问题不上传、不保留。学生登录后才能打开课件、提交学习事件或使用在线讲解。教师注册需要一次性开班码，班级邀请码只赋予入班资格。此环境用于课程测试，正式教育网使用仍需校方确认系统边界和数据处理方式，并完成要求的等级保护测评。

## 课堂账号版已实施的控制

12 月 24 日[软件整改清单与现场复验](等保三级软件整改与复验.md)逐项对应 D-01 到 D-21。公网保留课程账号登录。可在账号设置绑定验证器，换设备和找回密码须验证动态码或备用码。签名清单由服务启动前的独立校验器核对。

| 环节 | 处理办法 | 对应检查 |
|---|---|---|
| 身份 | [口令](../../code/backend/platform/accounts.js)采用随机盐和 scrypt，N=32768、r=8、p=3。登录失败受 15 分钟内 5 次额度限制。另限制并发散列和会话数。恢复码一次有效，改密或找回后旧会话失效 | IT-P01、02 |
| 会话与跨站请求 | 公网 Cookie 设 Secure、HttpOnly、SameSite=Lax，作用路径为 /promaic/。空闲 30 分钟或最长七天后失效。服务核对主机、转发协议与 POST 来源，只收同源 JSON，请求体最多 16 KiB | IT-P02、09 |
| 访问范围 | 学生只读写本人学习记录。教师访问所带班级的课程与结构化回放。自学内容、笔记、师生以外的记录和问答原文不进入教师回放。选填理由只保留核对结果 | IT-P03、05、07 |
| 数据保护 | [课堂存储](../../code/backend/platform/store.js)用 HKDF 按用途派生密钥。学习详情、摘要等字段用 AES-256-GCM 保护。会话令牌、恢复码与开班码用带密钥的摘要查找。账号名按摘要查找，代号保存在加密资料中。角色、关系、时间和部分索引仍是数据库可读字段 | IT-P01、07 |
| 重试与异步响应 | [提交入口](../../code/backend/platform/study.js)核对事件编号、内容摘要和版本。模型等待在数据库事务之外。提交前复查会话、账号选项和任务时限，拒绝失效结果 | IT-P04、06、11 |
| 课件隔离 | 仅提供[资源清单](../../data/course-packs/openmaic/catalog.json)内的文件并核对摘要。课件在受限 iframe 中运行，只准执行课内脚本，禁用同源权限、联网和表单提交。父页校验消息来源，服务端校验阶段、页码、控件、情形和参数 | [课件测试](../../tests/unit/openmaic.test.js) · [浏览器测试](../../tests/e2e/platform.test.js) |
| 审计与恢复 | 记录操作、时间、主体摘要及前一条签名，使用 HMAC 检查记录链。数据库在线备份后用匹配密钥重新打开副本。单机签名链仍需独立的外部检查点来识别整库回退 | IT-P07 · [部署与复原](deployment.md) |

## 数据库与交叉测试

- PostgreSQL 16 独立运行，只接受本机套接字连接。peer 校验系统身份。应用角色不能创建结构、改写审计或更改密钥核对值。主密钥与模型配置经 systemd 凭据进入进程。恢复时先在空库校验。[配置与备份](PostgreSQL.md)
- 集中注册按密码处理开销排队，最多四项并行、32 项等待，等待上限 12 秒。超限请求提示稍后重试。会话、频率保护与角色校验仍然有效。
- 图下输入保留在页面内。两种互测表使用不同的标签页暂存键，填写内容不发往服务器。可续填草稿和 Markdown 一经下载由测试者保管。报告、Issue 与截图应移除身份和入班信息。

## 智能体边界

1. [输入护栏](../../code/core_engine/learning_agent/guardrails.js)检查课程范围、敏感内容、代答和绕过要求。学生可以停止或清空问答、撤回最近一轮、删除自学记录、关闭跨课记忆和在线讲解。关闭记忆不会删除已交作业。
2. 学生开启在线讲解后，按请求类型提供题干、课程片段、问题、当前任务最近四条对话、相关学习摘要或选填思路。教师备课使用班级汇总与课程材料。账号、认证信息、笔记和教师留言不作为模型上下文。项目不读取研究账号或参与者数据。
3. [推理适配器](../../code/backend/platform/inference.js)只访问允许的 HTTPS 端点。并发上限 6，超时 12 秒。默认每账号每分钟 6 次，班级和自学分别限每天 36 次和 6 次，站点每天 600 次。请求不符、超限、超时或结果验证失败时改用课内材料。独立检查期间服务端关闭求助。
4. 学生提交的正文作为数据传入模型。程序限制允许使用的出处和工具。数值计算、授权、判分、保存与发布由程序执行。即使引文编号有效，回答与原文是否一致仍需结合具体问题核对。学生可以展开所引片段和播放原声。
5. 当前学生可管理自学内容和对话。班级作答及教师留言持续保留。交叉测试用测试账号，测试表只存当前标签页，导出时请移除个人标识。学校正式启用前需确定留存、删除和申诉流程。

### 后台任务和模型权限

教师开启一次观察后，服务器按规则和疑点生成仅在本次观察中可比较的学生标记。计数达到阈值才写入备课待办。任务只能读取当前教师所带课程的汇总和材料。后台使用在线模型需要额外勾选授权。关闭在线讲解会撤销在线观察，关闭课程任务会删除该课观察。停止后重新检查授权，已发出的上游请求可能已经计费用量。

一次备课最多四轮，整轮推理最多 18 秒。每轮只接收一个有明确参数结构的函数调用。教案引用的片段必须出现在本轮检索结果中，模型没有发布与改分工具。教师确认草稿时重新核验课程和班情版本。服务商异常时先用课包，连续三次传输失败或超时后熔断 30 秒。

运行记录只保存节点、动作、原因码、候选材料编号、课程版本、用量等核验字段，和备课提案一样定期清理 30 天前的数据。教师只可读取本班当前课节的记录。导出文件由教师保管。数据库备份按独立的备份留存策略管理。[验证范围](../../tests/integration/agent-workspace.test.js)

### 回访、投屏与草稿

- 同一班级的布置名单由教师预览确认。账号归属、学习编号、任务截止、重复请求和回访步骤都在服务端复核。未交理由时，学生侧不给结论判分，教师也不能读取未完成的回访选择。
- 课堂投屏只渲染新例题。打开时隐藏后台名单，打印时移除工作台和操作按钮。教师账号本身有权访问本班名单，关闭投屏前应先停止屏幕共享。
- 未提交的问题和笔记临时保存在当前页内存。退出、登录失效和删除对应自学记录时清理。已经提交的笔记与对话可跨设备读取。收藏按账号和资源标识去重。
- 站点在线次数设为零时，首个请求也不会外发。数字指令直接调用程序重算，超出可选值时保留原表。见 IT-P18 至 20、IT-R01 至 02 和 E2E-23 至 29。

## 三级等保准备情况

对照[课程安全要求](https://github.com/bettermorn/IntelligentSWEPractice/blob/main/docs/%E7%AD%89%E4%BF%9D%E4%B8%89%E7%BA%A7_%E8%BD%AF%E4%BB%B6%E8%AE%BE%E8%AE%A1%E5%BC%80%E5%8F%91%E9%83%A8%E7%BD%B2%E8%A6%81%E6%B1%82.md)、[GB/T 22239—2019](https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=BAFB47E8874764186BDB7865E8344DAF)与[GB/T 28448—2019](https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=7E736CDF4502B6FF1258DD250AA3EC8C)，下表列出应用侧可出示的材料和需要校方协同的工作。

| 审查事项 | 应用侧已有材料 | 仍要落实 |
|---|---|---|
| 鉴别、授权与特权账号 | 一次性开班码、班级归属、验证器和一次性备用码、命令职责互斥规则 | 校方身份体系、鉴别策略审批、实际三员分工和权限复核 |
| 网络边界与运行环境 | HTTPS 子路径、限流、回环端口、服务沙箱 | 确定保护对象、网络分区和出站白名单，复核同域其他应用的信任边界、主机基线和监测 |
| 数据及模型服务 | 数据字段清单、最小上下文、开关、项目独立存储 | 数据分类分级、外部模型授权与合同、保存期限、个人信息处理和密码应用方案 |
| 审计、备份与应急 | 审计验签、备份副本复验、版本回切步骤 | 集中日志、留存与告警、异地备份、密钥托管与轮换、恢复时间与可接受数据损失、应急演练 |
| 开发及交付 | 测试用例、CI、依赖锁、[缺陷记录](code_review.md) | 校方变更审批、环境隔离证据、第三方测评及整改复核 |

[安全检查参考](https://github.com/bettermorn/agent-web-security/blob/main/CodeSecuritySKILL.md) · [操作说明](https://github.com/bettermorn/agent-web-security/blob/main/CodeSecuritySkill-%E4%BD%BF%E7%94%A8%E8%AF%B4%E6%98%8E.md) · [护栏参考](https://github.com/bettermorn/TCMRxAgent/blob/main/agent/tcmagent/core/guardrails.py) · [集成测试用例](../../tests/integration/测试用例.md)

<details>
<summary>早期试用服务和独立机构令牌服务的安全设计与运维记录</summary>

知点提供两种运行配置。演示配置默认监听回环地址，使用匿名学习记录。机构部署使用 HTTPS，由机构身份系统完成多因素鉴别。应用校验访问令牌并按班级分配学生、教师和审计员权限。

## 身份与授权

机构签发面向课堂 API 的 RS256 访问令牌，应用使用配置绑定的 RSA 公钥验签。令牌包含 `iss`、`aud`、`sub`、`client_id`、`jti`、`iat`、`exp` 和机构认可的 `acr`，如带 `nbf` 则一并校验生效时间。令牌有效期最长 15 分钟。`acr` 所代表的鉴别方式由机构身份系统执行并验证。 [访问令牌规范](https://www.rfc-editor.org/rfc/rfc9068.html#section-4) · [JWT 安全实践](https://www.rfc-editor.org/rfc/rfc8725.html)

命令行及服务客户端使用 `Authorization: Bearer`。浏览器通过与课堂同源的机构登录服务取得 `__Host-edu-promaic` Cookie。登录服务设置 `Secure`、`HttpOnly`、`Path=/` 和 `SameSite=Lax` 或 `SameSite=Strict`，将 Cookie 限定在本站主机。携带 Cookie 的写入必须来自配置中的 HTTPS 源。学生、教师和审计员权限由服务端班级名册确定。

| 角色 | 班级权限 |
|---|---|
| 学生 | 读取已发布课件，创建、恢复和提交本人学习会话 |
| 教师 | 发布所管班级的课程，查看该班汇总与回放，导出只含会话编号和学习结果的 CSV |
| 审计员 | 通过 `GET /api/classroom/audit?class=班级编号` 读取本班当前审计分段的最近 50 条记录 |

## 学习记录与智能体

受保护的课堂记录按班级保存，使用 AES-256-GCM 加密。审计按请求记录操作、结果、时间和主体代号，使用独立密钥计算 HMAC 链。审计报表面向运营人员，学习回放面向授课教师。轮换数据或审计密钥前，先验证现有记录的读取、恢复和迁移流程。

机构可通过 `sessionRetentionDays` 启用会话留存策略，天数从创建或最后一次成功提交起算。读取和重试沿用原到期时间。应用在启动和运行期间每小时清理到期会话，读取和写入学习记录前也会检查。缺少可信时间的旧记录从首次检查起保留一个完整周期。清理审计只记录班级和处理结果。备份、归档和已导出的文件按机构各自的留存策略处理。

服务端根据会话阶段决定是否提供帮助。独立验证阶段只接受作答。智能体按当前课包版本查询已发布材料，使用限定的工具和引用范围。任务输入为课包版本、练习阶段和结构化学习状态，机构账号标识留在身份与会话层。 [系统架构](architecture.md)

## 机构部署

1. 配置机构身份系统和 HTTPS 站点。为课堂 API 注册专用受众，确认令牌的 `acr` 对应机构批准的多因素鉴别方式。把签发方公钥、站点 TLS 证书和私钥放在专用服务账号可读的位置。
2. 准备部署配置。`issuer` 对应签发方声明，`origin` 为课堂对外的 HTTPS 源。将实际班级与机构账号编号录入 `memberships` 名册，同一账号在同一班级对应一个角色。以下为示例配置。

   ```json
   {
     "issuer": "https://identity.example.edu",
     "audience": "https://learn.example.edu/api",
     "origin": "https://learn.example.edu",
     "publicKeyFile": "/etc/edu-promaic/identity-public.pem",
     "acceptedAcr": ["urn:example:auth:mfa"],
     "memberships": [
       { "subject": "student-01", "classId": "calculus-a", "role": "student" },
       { "subject": "teacher-01", "classId": "calculus-a", "role": "teacher" },
       { "subject": "auditor-01", "classId": "calculus-a", "role": "auditor" }
     ],
     "defaultClass": "calculus-a",
     "sessionRetentionDays": 30,
     "dataDirectory": "/var/lib/edu-promaic",
     "tlsCertFile": "/etc/edu-promaic/tls/chain.pem",
     "tlsKeyFile": "/etc/edu-promaic/tls/private-key.pem"
   }
   ```

3. 为 `dataDirectory` 设置服务账号专有权限。通过 `CLASSROOM_STORE_KEY_FILE` 和 `CLASSROOM_AUDIT_KEY_FILE` 提供两个凭证文件，分别保存独立的 32 字节密钥，使用标准 Base64 编码。也可由密钥服务直接注入 `CLASSROOM_STORE_KEY` 和 `CLASSROOM_AUDIT_KEY`。每项密钥选择一种注入方式。课堂数据目录由一个服务进程写入。 [Linux 部署示例](deployment.md)
4. 启动受保护配置，按接入拓扑设置 `HOST` 和 `PORT`。通过机构登录服务完成浏览器登录，用三个角色分别验收学习、发布和审计操作，再用另一个班级确认访问隔离。

   ```bash
   npm ci --ignore-scripts --omit=dev
   NODE_ENV=production CLASSROOM_PROFILE=protected CLASSROOM_SECURITY_CONFIG=/etc/edu-promaic/security.json npm start
   ```

`npm test` 验证授权、留存、加密恢复和审计。`npm run test:protected` 使用临时证书验证文件凭据、到期清理、停机轮转和重启续写。Nginx 测试核对两段 HTTPS、应用授权及日志关联。在目标环境使用验收账号核对机构登录、证书信任链、身份目录、存储和日志接入。机构启用外部选材时，模型输入限于公开课包片段和提示等级。 [系统架构](architecture.md) · [Linux 部署](deployment.md) · [代码质量报告](code_quality.md)

## 审计归档与备份恢复

首次归档时，在可信环境运行 `classroom-audit.js export`，将审计快照和签名检查点交给独立的日志保管方。后续归档带上已保管的检查点。命令验证当前审计链是否延续已确认的历史，再写入新的归档文件。若历史被截短或分叉，命令返回错误。

```bash
export CLASSROOM_AUDIT_KEY_FILE=/etc/edu-promaic/credentials/audit-key
checkpoint=$(node scripts/classroom-audit.js export \
  --file /var/lib/edu-promaic/access-audit.json \
  --checkpoint /srv/audit-custody/previous-checkpoint.json \
  --out /srv/audit-custody/next-audit.json) && \
  (set -C; printf '%s\n' "$checkpoint" > /srv/audit-custody/next-checkpoint.json)
```

首次可信归档省略 `--checkpoint`。复核时可用 `verify` 代替 `export`，保留 `--file` 和 `--checkpoint` 参数并省略 `--out`。归档目录和密钥按岗位分开保管。

活动分段上限为 2 MiB。使用量达到 80% 时安排归档窗口，达到 95% 时优先轮转。服务在启动和跨过阈值时记录 `CLASSROOM_AUDIT_CAPACITY`，每个进程对同一级别记录一次。日志只含告警级别、已用字节和容量上限，可转发至机构日志平台。

受保护操作先写入授权记录，为结果在当前分段内预留空间。容量不足时返回 `503`，业务操作尚未执行。客户端提前断开时，审计结果记为 `error`，表示响应未完成。异常停机或审计写入失败后，按请求编号复核有授权记录而缺少结果的操作。

轮转在维护窗口进行。停止写入后导出当前分段，将完整归档和对应的末尾检查点交由独立保管。`rollover` 核对活动分段、归档与检查点，在新路径生成续写候选，沿用上一段的序号和链头。

```bash
node scripts/classroom-audit.js rollover \
  --file /var/lib/edu-promaic/access-audit.json \
  --archive /srv/audit-custody/current-audit.json \
  --checkpoint /srv/audit-custody/current-checkpoint.json \
  --out /var/lib/edu-promaic/access-audit.next.json
node scripts/classroom-audit.js verify \
  --file /var/lib/edu-promaic/access-audit.next.json \
  --checkpoint /srv/audit-custody/current-checkpoint.json
```

管理员核对候选文件的服务账号权限，在同一目录原子替换活动文件，然后重启。机构可将 `auditCheckpointFile` 指向由独立保管方提供的只读检查点。启动时会核对其与活动分段的关系。每次切换把配置指向新的归档末尾检查点，跨分段核查从各段归档依次进行。

备份操作在维护窗口执行，先停止对课堂数据目录的写入。命令验证课程快照、审计链及备份清单，生成可独立保管的密文副本。恢复较早的学习快照时，用 `--audit-from` 和 `--checkpoint` 保留经过核对的现行审计链。恢复到新目录后，机构先用验收账号核对会话和审计，再按变更流程切换正式数据目录。

```bash
export CLASSROOM_STORE_KEY_FILE=/etc/edu-promaic/credentials/store-key
export CLASSROOM_AUDIT_KEY_FILE=/etc/edu-promaic/credentials/audit-key
node scripts/classroom-backup.js backup /var/lib/edu-promaic /srv/edu-backups/run-001
node scripts/classroom-backup.js verify /srv/edu-backups/run-001
node scripts/classroom-backup.js restore /srv/edu-backups/run-001 /srv/edu-restore/run-001 \
  --audit-from /var/lib/edu-promaic/access-audit.json \
  --checkpoint /srv/audit-custody/current-checkpoint.json
```

备份和恢复使用全新目标目录。保管密钥时保留各备份对应的密钥版本，记录实际恢复用时以及可恢复的数据时间点。审计归档和课堂备份分别匹配机构的日志与学习数据留存策略。

## 等保三级对照

项目以 GB/T 22239—2019 的第三级安全要求作为机构部署目标。运营单位依据实际业务影响和系统边界定级、办理备案，并将目标环境交由符合条件的测评机构按 GB/T 28448—2019 开展等级测评。云部署同时核对适用的云计算安全扩展要求和供应方责任。第三级系统每年至少测评、自查各一次，整改后保留可复核材料。 [定级与实施标准目录](https://openstd.samr.gov.cn/bzgk/std/std_list?p.p1=0&p.p2=%E7%BD%91%E7%BB%9C%E5%AE%89%E5%85%A8%E7%AD%89%E7%BA%A7%E4%BF%9D%E6%8A%A4&p.p90=circulation_date&p.p91=desc) · [安全基本要求](https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=BAFB47E8874764186BDB7865E8344DAF) · [等级测评要求](https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=7E736CDF4502B6FF1258DD250AA3EC8C) · [信息安全等级保护管理办法](https://www.miit.gov.cn/jgsj/xxjsfzs/xxgk/art/2020/art_a981907528694176a61b5b52c2d19895.html)

| 控制领域 | 应用交付 | 目标环境验收材料 |
|---|---|---|
| 安全物理环境 | 部署边界和设备清单随机构配置确定 | 机房或云平台的环境、物理访问和容灾证明 |
| 安全通信网络与区域边界 | HTTPS、同源写入和身份验证 | 网络拓扑、区域划分、出入口策略、传输保护、监测告警和模型访问边界 |
| 安全计算环境 | 令牌验签、班级与会话授权、会话期限、快照加密、核验式备份恢复、练习阶段门控及 Linux 最小权限服务单元 | 机构多因素鉴别策略、OS 和服务加固、密钥管理、数据分类、备份与恢复演练 |
| 安全管理中心 | 独立审计员角色、审计链、归档和分段续写及启动检查点核验 | 安全日志集中采集和告警值守、访问分权、统一时钟与日志留存。相关网络日志按《网络安全法》第二十三条留存不少于六个月。 [现行网络安全法](https://shca.miit.gov.cn/zwgk/zcwj/flfg/art/2025/art_c502acb4374848e0a7752925c72fe775.html) |
| 安全管理制度、机构、人员、建设及运维 | 部署手册、权限边界、版本记录和质量检查 | 岗位职责、账号开通与撤销流程、变更审批、供应商管理、培训、应急演练和事件处置记录 |

商用密码应用单独按系统适用规定管理。依法需要使用商用密码保护的系统，应由运营方制定密码应用方案、核对密码产品及服务要求，并开展商用密码应用安全性评估。 [信息系统密码应用基本要求](https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=53282C88712CE157043B7A2C590278FC) · [商用密码应用安全性评估管理办法](https://www.sca.gov.cn/sca/xxgk/2023-10/07/content_1061109.shtml)

</details>
