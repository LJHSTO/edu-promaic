# 知点课堂的部署、验收与恢复

## 12 月 28 日　双组实验投影

[公网课堂](https://edu-foundation.ecnu.edu.cn/promaic/)本次发布的应用版本为 [ec7d944](https://github.com/LJHSTO/edu-promaic/commit/ec7d94418b826c3a4dfb503744611ff97f5f8160)。切换前核对 PostgreSQL 数据库、审计签名及备份恢复，恢复检查覆盖 20 张表。签名清单验证 6,291 个文件，本次切换至就绪用时 1.29 秒。再查数据库及审计签名，结果正常。

核对 61 个公开资源，健康与就绪检查正常，匿名会话没有用户，产品视频的范围请求返回 206。新建合成学生登录，在复合函数实验记录相同的两组 x。第一组保持安静，第二组试算 P0 后采用 P0。学生提交不同条件后，页面从一步变为两步，再由学生自选反例结束。[公网操作记录](../../tests/investigation/projection/public.json) · [与本机联机对照](../../tests/investigation/projection/README.md)

## 12 月 27 日　主动实验与宽屏复验

[公网课堂](https://edu-foundation.ecnu.edu.cn/promaic/)当日运行 [0c0fa56](https://github.com/LJHSTO/edu-promaic/commit/0c0fa566f8249ed5fcfccc8259fc3792da995221)。先发布 4c74842 的程序与资源，再更新课件和清单。两次都在独立版本目录校验签名，备份后切换应用，分别在 1,330 ms 和 1,295 ms 后得到就绪响应。签名清单各含 6,290 个文件。当前版本未改变数据库表结构。

逐项比对 60 个公开资源，存活与就绪正常，访客状态没有登录用户，产品视频范围请求返回 206。登录后实际操作复合函数与割线课件，验证改数重算、学生提出算式、原图与副本隔离、跨会话恢复，以及宽屏和手机布局。[发布清单与校验摘要](../../tests/investigation/verification.json) · [公开操作回放数据](../../tests/investigation/public.json)


[公网测试环境](https://edu-foundation.ecnu.edu.cn/promaic/) · [健康检查](https://edu-foundation.ecnu.edu.cn/promaic/api/health) · [运行分析](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#architecture) · [交叉测试表](https://edu-foundation.ecnu.edu.cn/promaic/check.html) · [产品介绍](https://edu-foundation.ecnu.edu.cn/promaic/intro.mp4?v=2)

## 12 月 27 日　投屏选题和运行分析

[课堂测试站](https://edu-foundation.ecnu.edu.cn/promaic/)此前运行 [9068bf1](https://github.com/LJHSTO/edu-promaic/commit/9068bf177bfd3310367b12aa1741b9137971557f)。[前次更新](https://github.com/LJHSTO/edu-promaic/commit/3d1d875daa89abddc52f109d78c7143904ebc6bd)先完成投屏配题修复，本次应用更新只涉及运行分析前端和样本。两次切换前均校验签名，检查专用库，恢复备份到隔离环境并核对 20 张表和审计记录。最终制品验证 6,277 个文件。服务切换到就绪检查成功用时 1,321 ms。

逐个核对 51 个公开资源。课堂健康和就绪接口可用，访客状态没有登录用户，产品视频范围请求返回 206。原班 11 步课堂作答、回访两项选择、独立题与提案均可读回。[复验结果](../../tests/lesson/verification.json) · [应用检查](https://github.com/LJHSTO/edu-promaic/actions/runs/51978763714) · [复现方式](../../tests/lesson/README.md)

## 12 月 23 日　迁入 PostgreSQL

12 月 23 日，[公网测试环境](https://edu-foundation.ecnu.edu.cn/promaic/)使用 Ubuntu 24、Node.js 24、PostgreSQL 16.16 和 systemd。Caddy 把 `/promaic/` 下的请求转给回环地址上的[课堂服务](../../code/backend/platform/server.js)。[课堂版本 17aaf95](https://github.com/LJHSTO/edu-promaic/commit/17aaf9538cac61f9ada42ab0b410b410d36afebe) · [数据库初始化、迁移与恢复](PostgreSQL.md) · [安全与合规事项](security.md)

发布前用旧库的隔离快照演练迁移、回迁和原生恢复。停写后从最终快照迁入 20 张目标表，原有学习事件补齐回执。切换后检查[数据库就绪](https://edu-foundation.ecnu.edu.cn/promaic/api/ready)、旧教师和四个合成学生账号、课件音轨、未完成邀请和待审核建议。48 个前端文件与本地一致，产品视频分段返回 206。

生产进程通过 PostgreSQL 的本机套接字访问数据，不对外开放数据库端口。应用启动时检查密钥和 schema 版本，只有明确的管理命令可以建表或迁入。配置缺失时应检查覆盖单元和凭据，避免误启动一套空的本地开发环境。

后台任务租约为 45 秒。手动备课使用 SSE，网关应保持事件流响应，按顺序核对 step 和 result。上游推理不可用时课堂仍提供本地课包。数据库就绪探针独立检查存储。

## 12 月 26 日复核

当日公网应用为 [081ac20](https://github.com/LJHSTO/edu-promaic/commit/081ac20e9787cd32c699816c04b1e24210402d20)。就绪与健康检查通过，匿名状态无用户，51 个公开资源与当前版本内容一致。产品视频分段返回 206。在独立答辩班，教师退出后新增一名符合条件的学生，生成一份待审建议。教师重新登录能播放原声、展开两条预测复算、查看真实工具路径。学生端保留一条未接受的邀请。[资源摘要与回归](media/engineering/20261226/verification.json) · [运行记录](media/engineering/20261226/public-runtime.json)

12 月 31 日计划重查入口、两种登录、跨设备接续、视频分段、班级权限和恢复记录。答辩前在临时班运行 [E2E-46](../../tests/e2e/rehearsal.test.js)，核对线上演示班时保留待审状态。

## 12 月 24 日签名发布

[课堂 081ac20](https://github.com/LJHSTO/edu-promaic/commit/081ac20e9787cd32c699816c04b1e24210402d20)接收 TanTeam 互测反馈后发布。服务核验了签名包中的 6,277 个文件。切换前把备份恢复到隔离内存库并验证 20 张表。切换后约 1.1 秒就绪，51 个公开文件与签名包逐个匹配，首页、课件、在线讲解、停止和独立检查通过[公网复验](../../tests/TanTeam互测整改.md)。本次沿用 PostgreSQL 16 的库表结构。教师导出在末尾新增“首轮已作答”列。

[前一版 222adbf](https://github.com/LJHSTO/edu-promaic/commit/222adbf5311576f6f4d741ea7ec3b7e3811bfbc5)使用独立发布目录和服务启动校验。上线后核对 49 个公开资源、媒体分段 206、两个服务状态、数据库就绪、签名与审计链。版本切换后对新快照执行 20 张表的隔离内存恢复。[运行结果](media/engineering/20261224/verification.json)

## 构建与发布

在已审核的提交上执行。以下命令为同机 Linux 部署示例。每次发布都使用新的提交目录，账号和密钥留在发布目录外。构建机和目标机分离时，同时传送依赖、课件、交叉测试页和锁文件，核对归档的 SHA-256 后再解包。

```bash
set -eu
commit=$(git rev-parse HEAD)
bundle=$(mktemp -d)
root=/opt/edu-promaic-platform
release="$root/releases/$commit"
git archive "$commit" code tests/cross-user data/course-packs/openmaic deployment/linux package.json package-lock.json | tar -x -C "$bundle"
(cd "$bundle" && npm ci --ignore-scripts --omit=dev --no-bin-links)
# 在受控构建机准备签名私钥。只在首次建立独立信任关系时生成一对密钥。
: "${RELEASE_SIGNING_KEY:?指定构建机上的签名私钥路径}"
node deployment/linux/release.mjs sign "$bundle" "$RELEASE_SIGNING_KEY" "$commit"
node deployment/linux/release.mjs verify "$bundle" "$RELEASE_SIGNING_KEY.pub" "$commit"
sudo install -d -m 0755 "$root/releases" "$root/public"
sudo mkdir -m 0755 "$release"
sudo cp -a "$bundle/." "$release/"
sudo chown -R root:root "$release"
sudo chmod -R a+rX,go-w "$release"
# 目标机仅以已经登记的公钥验签。首次登记见下一节。
sudo node "$root/release-check.mjs" verify "$release" /etc/edu-promaic-platform/release.pub
sudo install -o root -g root -m 0700 deployment/linux/platform-admin.sh "$root/platform-admin"
sudo install -m 0644 docs/software/media/原型完整体验.mp4 "$root/public/intro.mp4.next"
sudo mv -Tf "$root/public/intro.mp4.next" "$root/public/intro.mp4"
```

## 签名公钥登记与管理身份

首次装机先准备下节所列服务和专用配置目录，在首包核验前完成公钥登记。受控构建机可使用 `node deployment/linux/release.mjs keygen "$RELEASE_SIGNING_KEY"` 生成 Ed25519 密钥对。私钥文件权限设为 0600，只留在构建机的受控目录。由管理员独立核对公钥指纹，将公钥装到项目的 `release.pub`，将受信版本的 [release.mjs](../../deployment/linux/release.mjs) 安装为项目根目录的 `release-check.mjs`。校验器与公钥均由 root 持有，位于版本目录外。服务覆盖单元 [platform-release.conf](../../deployment/linux/platform-release.conf) 使用项目 Node 运行时，需与实际安装路径一致。

```bash
# 在空白环境首次安装时，PUBLIC_KEY 指向已独立核验的公钥
sudo install -m 0644 "$PUBLIC_KEY" /etc/edu-promaic-platform/release.pub
sudo install -m 0644 deployment/linux/release.mjs /opt/edu-promaic-platform/release-check.mjs
sudo install -d -m 0755 /etc/systemd/system/edu-promaic-platform.service.d
sudo install -m 0644 deployment/linux/platform-release.conf /etc/systemd/system/edu-promaic-platform.service.d/
sudo systemctl daemon-reload
```

每次发布完成签名后保持版本目录只读，日志和数据库写入独立数据目录。启动前端到端验证会检查目录名、签名、路径集合与每个文件的 SHA-256。配置、密钥、视频和主机运行时由各自的运维流程负责。

账号策略在 `site.env` 中选择 `PROMAIC_AUTH_POLICY=classroom`、`teachers` 或 `campus`。校园模式还应准备由 root 持有、权限 0600 的 `/etc/edu-promaic-platform/operators.json`。名单键为 `system`、`security`、`audit`，值为校方指定的三个不同系统用户名。限定可通过 sudo 执行的入口后，再分别验证成功与拒绝路径。不要向用户开放任意 shell、数据库账号、凭据文件或可更改启动器的权限。

| 职责 | 通过项目 platform-admin 执行 |
|---|---|
| 系统运维 | codes、suspend、resume、backup、init-pg、migrate-pg |
| 安全管理 | block-export、allow-export |
| 审计 | verify、audit-summary |

账号类命令的参数为用户代号。停用和更改导出级别会撤销原会话。停用教师同时结束后台观察。未配置名单的课程测试站只在受限本机入口管理，尚未启用正式三员分权。

## 首次装机与配置

1. 准备 Node.js 24。服务单元默认使用 `/usr/bin/node`。本次测试机使用项目独立的 `/opt/edu-promaic-platform/runtime/node`，在 systemd 的服务覆盖配置中先用空的 `ExecStart=` 清除原命令，再指定 `ExecStart=/opt/edu-promaic-platform/runtime/node code/backend/platform/server.js`。
2. 创建仅 root 可读写的配置目录，放入[站点配置](../../deployment/linux/platform.env.example)。将 `PROMAIC_ORIGIN` 改为实际 HTTPS 源，不带路径、不带结尾斜杠。`PROMAIC_PATH=/promaic` 对应当前子路径。
3. 主密钥使用 32 个随机字节的标准 Base64 编码。只在全新环境生成，恢复或升级必须使用原有密钥。另存到受控的密钥保管系统。服务通过 [LoadCredential](../../deployment/linux/edu-promaic-platform.service) 读取。
4. 在线讲解按需启用。将获准的服务配置保存为同目录的 `model.json`，只含 `baseUrl`、`apiKey`、`model` 三个字段。当前适配器限定 DeepSeek 官方 HTTPS 接口。安装 [platform-model.conf](../../deployment/linux/platform-model.conf) 到 `/etc/systemd/system/edu-promaic-platform.service.d/`。不安装该覆盖文件时使用课内检索和计算工具。站点、主密钥和模型配置文件由 root 持有，权限为 0600。
5. 将 [Caddy 路由示例](../../deployment/linux/caddy-platform.example.conf)合入现有站点，修改主机名，并在入口受信代理上覆盖转发协议。若由 Caddy 直接终止 TLS，用实际 HTTPS 协议替代示例中的上游请求头。应用保留子路径，仅视频路由去掉前缀。修改路径时同步变更 Cookie 名和网关匹配条件。校验配置后平滑加载，复测原站点路由。

全新环境的配置示例需要管理员在启动前编辑站点源。

```bash
cfg=/etc/edu-promaic-platform
sudo install -d -o root -g root -m 0700 "$cfg"
sudo sh -c 'set -C; umask 077; openssl rand -base64 32 > "$1/master"' sh "$cfg"
sudo install -m 0600 deployment/linux/platform.env.example "$cfg/site.env"
sudoedit "$cfg/site.env"
sudo install -m 0644 deployment/linux/edu-promaic-platform.service /etc/systemd/system/
sudo systemd-analyze verify /etc/systemd/system/edu-promaic-platform.service
sudo systemctl daemon-reload
```

## 数据库与首次启用

要复制公网部署，先启动[数据库单元](../../deployment/linux/edu-promaic-db.service)，按[数据库文档](PostgreSQL.md)配置应用凭据、初始角色和数据。首次安装在下方建立 `current` 链接后、启动应用前执行初始化和收权。已有 SQLite 站点升级时先停写迁入，再启用应用。后续兼容同一结构的普通发布不重复迁移。

## 切换版本和验收

升级时先执行备份，记录旧的 `current` 指向和视频摘要。首次发布从建立链接开始。

```bash
sudo ln -sfn "$release" "$root/current.next"
sudo mv -Tf "$root/current.next" "$root/current"
sudo systemctl enable edu-promaic-platform
sudo systemctl restart edu-promaic-platform
sudo systemctl is-active edu-promaic-platform
sudo "$root/platform-admin" verify
url=https://edu-foundation.ecnu.edu.cn/promaic
curl -fsS "$url/api/health"
curl -fsS "$url/api/ready"
curl -fsS "$url/trace.html" | cmp - code/frontend/platform/trace.html
curl -fsS -o /dev/null -w '%{http_code}\n' "$url/check.html"
curl -fsS --range 0-63 -o /dev/null -w '%{http_code}\n' "$url/intro.mp4?v=2"
```

存活和就绪检查均应返回 `{"ready":true}`，记录表 200，视频分段 206。再用两个独立浏览器检查下列操作。

- 在安全终端执行 `sudo /opt/edu-promaic-platform/platform-admin codes 1`，私下交给教师。开班码默认 30 天内可用一次。教师注册、创建班级、发布“函数值与极限”。
- 学生用班级邀请码加入，在 OpenMAIC 页面展开推理、播放原声、改变参数。接受一次邀请，在另一台设备接续，完成独立检查。教师刷新后可以回放。班级闭环的复验见[课堂记录](../../tests/lesson/README.md)。
- 若已配置模型，经用户选择开启后，检查自由问题的回复来源、工具和讲解片段。关闭后验证本地材料仍然可用。使用无个人信息的测试问题。

- 教师预览名单、确认布置，学生跨设备完成结论与理由两步。核对独立题首答、回访问答、导出和投屏。停止屏幕共享后再退出投屏。
- 复查上一版账号和课程能否读取。用两个不同角色检查回访和收藏的访问范围。升级前在线备份，升级后分别核验新库和最近备份。

12 月 19 日，候选程序先在临时用户和隔离数据库上启动。第一次切换时，发布脚本的文本匹配没有识别新模块，按预案自动切回旧版。后续改用文件摘要核对并重新发布。最终版本检查 34 份公开资源，验证健康状态、视频分段、登录接续、回访结果和模型服务。[联调记录](code_quality.md)

## 备份与回滚

`sudo /opt/edu-promaic-platform/platform-admin backup` 生成可单独验证的 `campus.sqlite`。公网使用 PostgreSQL 一致性快照导出，保留原生 `pg_dump -Fc` 备份。恢复前先在新库用 `pg_restore -e -1` 复原，核对审计、数据和原账号流程。备份和主密钥分开受控保存。参见[两条已验证的恢复路径](PostgreSQL.md)和[管理员脚本](../../deployment/linux/platform-admin.sh)。

- **回滚程序时**，先确认驱动、账户凭据和结构兼容。自 51a97be 起，成功登录会将旧口令校验值升级为加密凭据记录。后续回切须选择能读该记录、执行二次验证且通过签名校验的版本。不得将已升级的数据库交给 17aaf95 等旧版程序。已发生新写入时不可直接启用切换前的旧库。保持当前数据库，再把 `release` 指向上次验证的目录，按上节的方式切换链接、重启并验收。视频可单独切回上一版。
- **本地 SQLite 恢复时**，先将备份复制到隔离目录，用匹配的主密钥和目标程序运行 `manage.js verify`。确认恢复点和影响范围后，停止写入并另存故障现场，保留原库、WAL 与 SHM。保持系统目录的所有权和访问权限，使用已验证的副本替换数据库。不可混用原库的 WAL、SHM。启动后复核登录、作答、历史版本和教师统计。
- **本机开发**默认地址为 [127.0.0.1:3000](http://127.0.0.1:3000/)。使用 `npm run admin -- verify` 或 `npm run admin -- backup /path/to/new.sqlite`。默认存储位于 `output/platform`。该密钥与公网环境各自独立。

<details>
<summary>早期机构令牌课堂的独立部署步骤，适用于 start:protected</summary>

参考部署由机构 HTTPS 网关和同机课堂服务组成。网关提供浏览器同源登录，校验 TLS 后转发至 `127.0.0.1:3443`。课堂服务使用独立系统账户，发布目录和配置由管理员管理，课堂快照由单个服务进程写入。 [安全与等保对照](security.md)

## 准备发布目录

选择支持 cgroup v2 IP 过滤的 Linux 和 systemd 252 或更新版本。参考单元要求 `/usr/bin/node` 为机构批准的 Node.js 22 或 24。以下命令在审核通过的提交上执行。构建账户先按锁文件安装生产依赖，再将产物交给管理员，便于核对提交号并回滚程序版本。

```bash
commit=$(git rev-parse HEAD)
bundle=$(mktemp -d)
git archive "$commit" code scripts package.json package-lock.json | tar -x -C "$bundle"
(cd "$bundle" && npm ci --ignore-scripts --omit=dev --no-bin-links)
# 在受控构建机准备签名私钥。只在首次建立独立信任关系时生成一对密钥。
: "${RELEASE_SIGNING_KEY:?指定构建机上的签名私钥路径}"
node deployment/linux/release.mjs sign "$bundle" "$RELEASE_SIGNING_KEY" "$commit"
node deployment/linux/release.mjs verify "$bundle" "$RELEASE_SIGNING_KEY.pub" "$commit"

release="/opt/edu-promaic/releases/$commit"
sudo install -d -m 0755 "$release"
sudo cp -a "$bundle/." "$release/"
sudo chown -R root:root "$release"
sudo chmod -R a+rX,go-w "$release"
# 目标机仅以已经登记的公钥验签。首次登记见下一节。
sudo node "$root/release-check.mjs" verify "$release" /etc/edu-promaic-platform/release.pub
sudo ln -sfn "$release" /opt/edu-promaic/current.next
sudo mv -Tf /opt/edu-promaic/current.next /opt/edu-promaic/current
```

## 装载配置与凭据

```bash
getent passwd edu-promaic >/dev/null || sudo useradd --system --user-group \
  --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin edu-promaic
sudo install -d -o root -g edu-promaic -m 0750 /etc/edu-promaic
sudo install -d -o root -g root -m 0700 /etc/edu-promaic/credentials
sudo install -o root -g edu-promaic -m 0640 deployment/linux/classroom.example.json \
  /etc/edu-promaic/classroom.json
sudo install -o root -g root -m 0644 deployment/linux/edu-promaic.service \
  /etc/systemd/system/edu-promaic.service
```

1. 编辑 `/etc/edu-promaic/classroom.json`，填写实际签发方、受众、站点源、机构批准的鉴别等级和班级名册。`origin` 填浏览器访问的公开 HTTPS 源，如 `https://learn.example.edu`。根据批准的学习数据留存规则填写 `sessionRetentionDays`，示例为 30 天。 [配置示例](../../deployment/linux/classroom.example.json)
2. 将机构 RSA 签发公钥安装为 `/etc/edu-promaic/identity-public.pem`，将后端证书链安装为 `/etc/edu-promaic/tls-chain.pem`。两者由 `root:edu-promaic` 持有，权限为 `0640`。请为后端证书设置网关使用的内部 DNS 名称。
3. 通过机构密钥分发流程把独立的存储密钥、审计密钥和后端 TLS 私钥分别写入 `/etc/edu-promaic/credentials/store-key`、`audit-key`、`tls-private.pem`。这些源文件由 `root:root` 持有，权限为 `0600`。存储密钥和审计密钥分别采用 32 字节的标准 Base64 表示。systemd 将凭据副本挂载为只读文件，用于服务启动。 [systemd 凭据说明](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html#Credentials)

```bash
sudo systemd-analyze verify /etc/systemd/system/edu-promaic.service
sudo systemctl daemon-reload
sudo systemctl enable --now edu-promaic.service
sudo systemctl status edu-promaic.service
```

单元固定回环监听与 HTTPS，限制服务的网络连接和系统权限。systemd 创建权限为 `0700` 的 `/var/lib/edu-promaic` 作为业务写入目录。参考配置使用内置检索和工具，应用网络仅开放回环。部署时在主机或网络防火墙保留入口策略，并核对内核实际启用 cgroup IP 过滤。 [参考单元](../../deployment/linux/edu-promaic.service) · [systemd 网络控制](https://www.freedesktop.org/software/systemd/man/latest/systemd.resource-control.html#IPAddressAllow=ADDRESS%5B/PREFIXLENGTH%5D%E2%80%A6)

## 配置网关与验收

将 Nginx 模板放入 `http` 配置区，例如 `/etc/nginx/conf.d/edu-promaic.conf`。填写浏览器访问的站点名和站点证书链、私钥路径，以及课堂服务证书上的内部名称和签发 CA。网关通过 HTTPS 转发至 `127.0.0.1:3443`，按内部名称校验证书。多个虚拟主机共用监听地址时，将默认虚拟主机的 TLS 版本和请求头容量与课堂配置对齐。先运行 `sudo nginx -t`，检查通过后再执行 `sudo systemctl reload nginx`。 [Nginx 课堂模板](../../deployment/linux/nginx-classroom.example.conf) · [Nginx 上游 TLS 配置](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_ssl_verify) · [TLS 虚拟主机选项](https://nginx.org/en/docs/http/ngx_http_ssl_module.html#ssl_protocols)

机构登录与回调在同一 HTTPS 源配置独立路由，由登录服务设置 `__Host-edu-promaic` Cookie。课堂路由保留客户端 `Origin` 和凭据，由应用按站点源、令牌声明与班级名册授予权限。 [浏览器凭据约定](security.md#身份与授权)

课堂访问日志只写时间、请求方法、状态和应用返回的请求编号。审计员用响应中的 `X-Request-Id` 关联授权及拒绝记录。错误日志用于故障诊断，按运维权限保管。 [Nginx 访问日志](https://nginx.org/en/docs/http/ngx_http_log_module.html#log_format) · [Nginx 上游响应变量](https://nginx.org/en/docs/http/ngx_http_upstream_module.html#var_upstream_http_)

- 确认端口 `3443` 只监听回环地址。通过网关访问 `/api/health`，核对受信任证书与 `200` 响应。
- 未登录时访问 `/api/classroom` 应返回 `401`。使用验收账号核对同班教师发布、学生作答和审计员读取记录，再验证跨班级或跨角色访问返回 `403`。
- 用 `systemd-analyze security edu-promaic.service` 核对进程账户、文件系统沙箱和网络设置，用 `journalctl -u edu-promaic.service` 查看启动与检查结果。服务启动检查与机构测评分别记录。 [安全验收矩阵](security.md#等保三级对照)

Linux 自动检查安装并启动参考服务单元，验证回环监听、运行账号和目录权限。网关测试用两份独立证书启动 Nginx 与课堂服务，核对同源授权、拒绝响应和签名审计。 [安装测试](../../tests/system/linux-service.sh) · [网关测试](../../tests/system/nginx-gateway.js)

运维可用 `journalctl -u edu-promaic.service --grep=CLASSROOM_AUDIT_CAPACITY` 查看审计容量事件，并在集中日志平台按 `warning` 和 `critical` 设告警。 [阈值与轮转步骤](security.md#审计归档与备份恢复) · [journalctl 筛选](https://www.freedesktop.org/software/systemd/man/latest/journalctl.html#-g)

升级时切换至审核过的发布目录并重启服务，随后重复健康、授权和作答验收。回滚程序时保留课堂数据目录，先核对快照格式与目标版本，再切回上一已验证的发布目录。机构按维护窗口执行审计轮转、启动检查点更新和数据恢复。 [运维步骤](security.md#审计归档与备份恢复)

</details>
