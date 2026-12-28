# 集成与端到端测试用例

[七列用例表](../../../tests/integration/测试用例.md) · [接口测试](../../../tests/integration/) · [浏览器场景](../../../tests/e2e/) · [数据库用例](../../../tests/postgres/)

119 行用例分为服务集成、浏览器场景和数据库验证。课程要求的输入、步骤和预期结果与可执行代码一起维护在仓库根目录的 `tests/` 下。

[主动实验服务 7 条](../../../tests/integration/experiment.test.js) · [真实课件 5 条](../../../tests/e2e/experiment.test.js) · [双组投影 3 条](../../../tests/e2e/projection.test.js) · [复算页 1 条](../../../tests/e2e/investigation-reader.test.js) · [数据库接续 1 条](../../../tests/postgres/investigation.test.js) · [执行与部署](../../../tests/investigation/verification.json)

| 重点 | 场景编号 | 操作后核对 |
|---|---|---|
| 幂等和权限 | IT-P03、IT-P04、PG-03 | 同一请求是否只生效一次，教师是否只能看本班 |
| 时机边界 | IT-P16、IT-P19、E2E-43 | 对比 44,999 和 45,000 毫秒，另测离开 180,001 毫秒、输入与看资料 |
| 课件和两端接续 | IT-P17、E2E-22、E2E-23 | 课件就绪，手机能接着做回访，投屏隐藏身份 |
| 外组反馈 | IT-PEER01–03、E2E-41–45 | 单独提问、400 和 401 字、分屏可达性、取消与进度 |
| 双组投影 | UI-X07–09 | 保持安静、主动发起、受限工具、重算、退出和无解处理 |
| 课堂回访 | IT-R01、E2E-47 | 两步交齐才投屏，保留所选解释，原首答不变，旧建议失效 |
| 教师离线 | E2E-46 | 教师退出、同错不同预测、接受后切换检查、教师查看复算并写入草稿 |

在仓库根目录运行 `npm run test:integration`。使用本机 Chrome 执行 `npm run test:e2e`。整节课用 `node scripts/rehearse.js --lesson --check`，教师退出后复算并写草稿用 `node scripts/rehearse.js --check`。数据库专测按[隔离库说明](../../software/PostgreSQL.md)执行。

开发组复验和外组打分分开保存。[互测报告与问题定位](../../../tests/TanTeam互测整改.md) · [单元用例](../unit/README.md) · [课程报告](../../report.md)
