# 答辩操作对照

12 月 23 日补充[公网首屏](../engineering/first-question.png)。先在本地计算图上改变点值，再进入教师与学生的独立窗口。[PostgreSQL 联调](../engineering/pg-model-17aaf95.json)保留了教师退出后的一次三轮自动备课。下方早先录制的两轮路径仍可在[时间轴](https://edu-foundation.ecnu.edu.cn/promaic/trace.html#automatic)查看。

[现场讲稿](../../../slides/答辩讲稿.md) · [课程总结](../../../retrospection/课程总结报告.md) · [产品视频](https://edu-foundation.ecnu.edu.cn/promaic/intro.mp4?v=2)

下列画面来自工程联调，覆盖了几条不同的学习记录。账号使用测试代号。先从[工作台](workspace.png)选择“函数值与极限”。

| 现场问题 | 学生端或教师端可见的变化 |
|---|---|
| 学生实际在操作什么 | [课堂全景](classroom.png) · [原生播放器](openmaic.png) · [展开第一步](first-step.png) · [概念讲解](canvas.png) |
| 还没答题，知点怎样帮忙 | [跳跃间断实验](diagram.png) · [对照两次读数](example.png) · [授权演示的副本](guide.png) |
| 同一疑点怎样跨越两道题 | [原函数图](problem.png) · [移动单点](cover.png) · [两次选择的依据](active.png) · [接受或纠正](invite.png) |
| 一种讲法没看懂怎么办 | [移动实心点](graph.png) · [比较数表](table.png) · [正确选项与理由冲突](reason.png) |
| 能否用于其他课节 | [约分条件](algebra.png) · [在 3 附近缩小差商间隔](numeric.png) |
| 学生什么时候自己做 | [独立检查](protect.png) · [下一轮安排](outcome.png) |
| 教师可以怎样复核 | [班级分母](summary.png) · [帮助汇总](replay.png) · [单步回放](player.png) · [更换预测重算](preview3.png) |

[课堂二维码](site-qr.png) · [仓库二维码](repo-qr.png) · [互测表二维码](check-qr.png) · [视频二维码](intro-qr.png)

## 12 月 20 日工程答辩页

| 页码 | 程序画面与数据 |
|---|---|
| 2 至 6 | [学生看到的邀请](../engineering/live-invite.png)　[首次判断](../engineering/live-invite-graph.png)　[接受后执行](../engineering/live-tutor-graph.png)　[时机对照](../engineering/live-policy.png) |
| 7 至 8 | [待审核提案](../engineering/live-proposal.png)　[后台两轮调用](../engineering/live-plan-graph.png)　[手动三轮调用](../engineering/campus-loop.png) |
| 9 | [复合函数课两轮提问原文](../engineering/planning-9-lessons.json) |
| 10 | [回访结论与理由](teacher-return.png)　[匿名投屏](debate-room.png) |
| 11 至 12 | [策略枚举](../../../../tests/eval/timing.test.js)　[课堂负载](../engineering/platform-benchmark-85db29d.json)　[运行记录](../engineering/runtime-85db29d.json) |

## 12 月 19 日新增的联调记录（旧稿页码）

| 讲解位置 | 可核对的界面 |
|---|---|
| 第 1、3 页 | [两侧读数和可调整点值](function-hero.png)　[预测和练习引出一次邀请](offer.png) |
| 第 9 页 | [指定间隔后再缩小十倍](difference.png) |
| 第 10 页 | [学生收到的回访结果](answer-and-reason.png)　[教师查看两项选择](teacher-return.png)　[按班汇总和讨论建议](class-brief.png) |
| 现场展示 | [课堂投屏](debate-room.png)　[揭晓后继续追问](debate-answer.png)　[教师跳到换方法的时刻](timeline.png)　[学生回顾](path.png) |

以上来自独立测试班和临时学生账号。回访题随轮次固定，其他账号的题面和选项顺序可能不同。
