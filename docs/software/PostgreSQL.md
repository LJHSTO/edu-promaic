# PostgreSQL 16 课堂存储与恢复

[PG-X01](../../tests/postgres/investigation.test.js)用独立库复现了实验重算。学生先接受一步建议，改到原点后得到两步，测试用相同编号重发并重开连接。新版进度、两步方案及唯一回执仍然相符，教师只有一条改数轨迹。本轮沿用原有表结构，课堂详情中保存实验状态，提交回执继续按记录、编号与版本判重。


[系统架构](architecture.md) · [运行环境](deployment.md) · [迁移与并发用例](../../tests/postgres/classroom.test.js) · [实测数据](code_quality.md) · [表结构](../../code/backend/platform/schema.js)

12 月 23 日，公网课堂将原有 SQLite 数据迁入 PostgreSQL 16.16。课堂服务通过本机 Unix 套接字连接，学生端、教师端和后台备课共用一套数据。SQLite 用于本地快速启动和可携带的恢复副本。

## 为什么把队列和课堂状态放在同一个库

学生刚提交的误选让班级达到观察阈值。此时系统要同时记住学生的选择、增加版本、记录触发证据、登记待办。如果记录已经显示提交成功，教师却等不到建议，就无法复盘这次决定。

1. **防重传。** [学习服务](../../code/backend/platform/study.js)用学习轮次和事件编号摘要组成唯一键。另一条唯一约束限制同一轮的版本号。相同事件和内容返回已有进度，换内容或争用版本时返回 409。
2. **处理多人同时提交。** 事务按账号串行修改自己的学习记录，持有对应课节的共享锁。教师发布或撤销时核对同一课节。观察行加锁后按人去重，满足条件才写 `plan_outbox`。写入失败时作答、计数、记录与待办一起回滚。
3. **把推理放到事务外。** [后台任务](../../code/backend/platform/watch.js)用 `FOR UPDATE SKIP LOCKED` 领取到期行，提交 45 秒租约后才调用工具。结束时检查租约、权限与当前课程。进程中断后任务可以重新领取。多次执行可能产生额外的模型调用，数据库约束和审核版本约束保护最终写入。
4. **保持教师控制。** 生成结果先进入待审列表。教师确认后生成草稿，再单独发布。切换设备、重新点击审核或打开旧页面都需重新核对归属和版本。已经开始的学习保留原课节。

### 驱动与并发边界

| 选项 | 取舍 |
|---|---|
| Node.js 内置 SQLite | 免装服务，适合本地复现、离线副本。写入串行，后台处理和多人同时更新共用写通道。 |
| PostgreSQL + `pg` 8.23.1 | 可以直接控制事务、行锁和领取语句。通过同一个连接完成一次事务，已有参数化语句可沿用。公网和 CI 采用 PostgreSQL 16。 |
| 另加 ORM、向量扩展或独立消息服务 | 目前只有 9 课，教师检索限定本课原声，学生按页、概念和先修关系取证。现有事务能覆盖作答与待办。待跨课程语义检索的漏召回或队列等待成为瓶颈后再比较引入成本。 |

[驱动](../../code/backend/platform/postgres.js)每个应用进程最多 10 个连接。获取连接、等锁各限 5 秒，单条语句 15 秒，事务空闲 20 秒。[存储层](../../code/backend/platform/store.js)用 AsyncLocalStorage 绑定事务连接，按需加事务级咨询锁。审计链尾更新顺序化。快照用可重复读、只读事务。对照 [node-postgres 事务说明](https://node-postgres.com/features/transactions)、[PostgreSQL 锁](https://www.postgresql.org/docs/16/explicit-locking.html)和[队列领取语义](https://www.postgresql.org/docs/16/sql-select.html)。

## 在独立环境复现

在仓库根目录使用非 root 用户、Node.js 24、Chrome 和 PostgreSQL 16 的命令行工具。Ubuntu 的可执行目录通常为 `/usr/lib/postgresql/16/bin`。临时实例只在自己的私有目录建立套接字。

```sh
npm ci --ignore-scripts
export PGBIN=/usr/lib/postgresql/16/bin
bash tests/system/postgres.sh
```

[脚本](../../tests/system/postgres.sh)自动创建和关闭临时实例，执行 PG-01 至 PG-08、快速负载、24 个课堂浏览器场景、管理员备份与重读。对应 [GitHub 检查](https://github.com/LJHSTO/edu-promaic/actions/runs/51360404013)。需要交互调试时，另起一套空的本机数据库。以下命令会在新目录中创建本机测试密钥，仅适用于首次试用。

```sh
set -eu
umask 077
work=$(mktemp -d /tmp/promaic-lab.XXXXXXXX)
"$PGBIN/initdb" --no-locale --encoding=UTF8 --auth-local=peer --auth-host=reject --data-checksums -D "$work/data"
"$PGBIN/pg_ctl" -D "$work/data" -l "$work/pg.log" -o "-k $work -c listen_addresses='' -p 5443" -w start
export PROMAIC_PG_FILE="$work/pg.json"
export PROMAIC_MASTER_FILE="$work/storage.key"
printf '{"host":"%s","database":"postgres","user":"%s","port":5443}\n' "$work" "$(id -un)" > "$PROMAIC_PG_FILE"
openssl rand -base64 32 > "$PROMAIC_MASTER_FILE"
npm run admin -- init-pg
npm run admin -- verify
npm run admin -- codes 1
npm start
```

访问 [localhost 工作台](http://127.0.0.1:3000/)。结束课堂服务用 Ctrl+C。在同一个终端备份、验证、关闭临时实例。

```sh
npm run admin -- backup "$work/campus.sqlite"
env -u PROMAIC_PG_FILE PROMAIC_DATA="$work" node code/backend/platform/manage.js verify
"$PGBIN/pg_ctl" -D "$work/data" -m fast -w stop
unset PROMAIC_PG_FILE PROMAIC_MASTER_FILE
```

若要在临时实例上测 30 人，先停止网页服务，在关库前依次执行 `PROMAIC_PG_TEST_FILE="$PROMAIC_PG_FILE" node scripts/benchmark-entry.js` 和 `PROMAIC_PG_TEST_FILE="$PROMAIC_PG_FILE" node scripts/benchmark-platform.js`。每次测试创建随机独立 schema，结束即清理。测试角色需具备创建 schema 的权限。不要给正式应用角色添加这个权限。

## 公网安装与迁移顺序

1. 先按[发布步骤](deployment.md)准备代码、凭据、数据目录和网关。数据库和应用分别运行在独立的 systemd 服务下。[数据库单元](../../deployment/linux/edu-promaic-db.service)适用于此测试机的 Ubuntu x86_64 私有安装，使用发行版 PostgreSQL 16 程序和匹配的 libpq。换机器时按实际安装位置调整二进制路径和库路径。
2. 数据库服务用户为 `edu-promaic-db`。用同一用户在全新数据目录 `/var/lib/edu-promaic-db/data` 初始化，启用数据校验和、本地 peer、拒绝主机连接，启动时 `listen_addresses` 为空。数据库只开放 `/run/edu-promaic-db` 套接字。建立独立数据库 `promaic` 和同名于应用系统用户的登录角色 `edu-promaic-platform`。该角色无超级用户、建库、建角色权限。[peer 身份验证](https://www.postgresql.org/docs/16/auth-peer.html)
3. 先用空的隔离库演练。保存旧版路径、数据库快照和对应密钥，检查审计顺序与外键。冻结原服务写入，再取最终一致快照。把快照放入应用私有的数据目录，保证应用可读。**旧库必须沿用原主密钥。** 只在指定的新数据库临时授予初始化所需的 CREATE 权限。
4. 在 `/etc/edu-promaic-platform/postgres.json` 设置以下配置，所有者 root，权限 0600。将[应用覆盖文件](../../deployment/linux/platform-postgres.conf)安装到 `/etc/systemd/system/edu-promaic-platform.service.d/`，执行 `systemctl daemon-reload`。管理员脚本依据配置文件选库，Web 服务依据覆盖文件选库。两处必须同时就位。
5. 指向新程序后，全新空库执行 `sudo /opt/edu-promaic-platform/platform-admin init-pg`。从旧版升级时改用 `sudo /opt/edu-promaic-platform/platform-admin migrate-pg final.sqlite`，其中 `final.sqlite` 代表停写后的快照文件名。命令只接收应用数据目录内的文件名。Web 启动不会自动执行建表。配置或主密钥不匹配时终止启动。
6. [迁移程序](../../code/backend/platform/transfer.js)读取旧库的 19 张表，从旧学习记录补齐第 20 张表 `study_receipts`。在目标事务内检查空库、按列复制、逐表比对字段值与有序记录、核对签名。目标已有业务数据时停止。保留源快照。
7. 管理员将应用创建的数据库对象移交专用所有者，撤销应用的建表、建 schema 权限和 public 的无关访问。应用保留 schema 使用权、表的业务读写及序列使用权，`settings` 只读、`audit` 只能读取和追加。用运行角色执行 `platform-admin verify`，再启用数据库与应用服务。检查 `/api/ready`、旧账号、开班码、保留中的学习、教师回看与新班首次提交。

```json
{"host":"/run/edu-promaic-db","port":5432,"database":"promaic","user":"edu-promaic-platform"}
```

## 备份、回退与恢复

| 情况 | 可执行的操作 |
|---|---|
| 日常导出 | `sudo /opt/edu-promaic-platform/platform-admin backup` 在 `/var/backups/edu-promaic-platform` 生成访问受限的新目录。导出一致性副本为 `campus.sqlite`，核对内容、完整性与审计。主密钥分开保管。 |
| PostgreSQL 原生恢复 | 使用受控数据库账户，执行 `pg_dump -Fc -d promaic -f classroom.dump`。先在隔离实例准备所需角色和全新空库，执行 `pg_restore -e -1 -d restore_check classroom.dump`。将核验配置指向恢复库，用对应密钥执行 `verify`、比对数据，再复验原账号流程。命令沿用操作环境指定的套接字和用户。 |
| 程序回滚 | 若旧程序支持同一结构和配置，可保留当前库切回兼容程序。早期 SQLite 版本不能直连 PostgreSQL。 |
| 存储回退 | 接受新写入前可返回停写快照。已有新写入时，先阻止写入并从当前库导出最新副本，用支持该结构的程序在新目录验证，再切换应用和凭据。保留原库、对应密钥和故障现场。 |

12 月 23 日完成原库迁入、可携带副本重读、原生备份异库恢复和旧账号复验。该次切换从发出停止服务命令到确认新库就绪约 2.68 秒。正式恢复目标仍需结合机构备份周期和独立恢复演练确定。[pg_dump](https://www.postgresql.org/docs/16/app-pgdump.html) · [pg_restore](https://www.postgresql.org/docs/16/app-pgrestore.html)
