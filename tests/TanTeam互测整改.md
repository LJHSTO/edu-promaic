# 从 TanTeam 互测到知点复验

[公网课堂](https://edu-foundation.ecnu.edu.cn/promaic/) · [TanTeam 原表与 9 张截图](https://github.com/Cloudlove93/SkillStudio/blob/f5e205c1166505d9f2243725545657d3eaa833ff/tests/Edu-ProMAIC_agent_demo_user_test/%E7%94%A8%E6%88%B7%E6%B5%8B%E8%AF%95%E8%A1%A8-%E5%AD%A6%E7%94%9F%E7%89%88.md) · [缺陷 #41](https://github.com/LJHSTO/edu-promaic/issues/41) · [已部署代码 081ac20](https://github.com/LJHSTO/edu-promaic/commit/081ac20e9787cd32c699816c04b1e24210402d20) · [自动检查](https://github.com/LJHSTO/edu-promaic/actions/runs/51500934600)

2026 年 12 月 24 日，TanTeam 在 Chrome 中体验 Edu-ProMAIC，给出 **21 项通过、12 项部分通过，推荐分 8/10**。他们能在登录后两步内拿到带依据的首答，分屏时却看不到退出和部分翻页操作。默认课包回复很快，测试者也没看到“停止生成”。[原表第八节](https://github.com/Cloudlove93/SkillStudio/blob/f5e205c1166505d9f2243725545657d3eaa833ff/tests/Edu-ProMAIC_agent_demo_user_test/%E7%94%A8%E6%88%B7%E6%B5%8B%E8%AF%95%E8%A1%A8-%E5%AD%A6%E7%94%9F%E7%89%88.md#八统计与结论)列出了他们最希望解决的三类问题。

我们复现了这 12 项反馈，并在同一天发布修订版。下表记录开发组的复验结果。外组评分保持原样。

## 先看主动学伴如何决定时机

用两个全新的自学记录打开“函数值与极限”，保持默认提醒偏好。两次都在练习里选 4，只改前面的预测。

| 第一步预测 | 随后选 4 时的表现 | 继续操作与检查 |
|---|---|---|
| 点值从 4 移到 5，极限跟着变成 5 | 两次选择都指向把点值当作极限。知点展示[两次选择](promaic-retest-1224/invite-coach.png)，先问是否要一起核对 | 接受后仍选“会跟着移动”，知点[换成两行数表](promaic-retest-1224/switched.png)。指出只有中间一列变了，[收起帮助](promaic-retest-1224/withdraw.png)。接下来的[独立检查](promaic-retest-1224/independent.png)没有助教入口 |
| 点值变动，极限仍是 2 | 只有练习误选，知点先留出自查时间。本次公网试走从误选提交完成到复核响应约 **46.0 秒**，返回 `QUIET_RECHECK`，随后[出现邀请](promaic-retest-1224/quiet-invite.png) | 打开资料、切到笔记、输入文字、切到后台时暂停累计。离开超过三分钟，旧误选失效。学生可以选“本题不再提醒”，之后仍能自己提问 |

第一条路径用课包，第二条开启了在线讲解。时机由课堂策略决定，在线模型负责授权后的讲解。要在相同条件下复算时机，教师可以对同一条班级记录使用“少一条线索，会怎样？”。[技术说明](../docs/software/architecture.md#学习端采用事件驱动的状态图)解释状态图、等待时间和复算条件。

| 375 像素宽的题目页 | 学生打开邀请后 |
|---|---|
| ![邀请放在题目上方，选项和思路输入区不被浮条遮挡](promaic-retest-1224/mobile-cue.png) | ![学生可查看预测和练习选择，接受、换方向、本题静默或先自己试](promaic-retest-1224/mobile-offer.png) |

页面根据这张卡片上的操作按钮能否点到决定是否保留快捷入口。浏览器本地判断位置。教师侧的邀请次数表示系统发出的次数，无法据此判断学生是否读懂。

## 12 项反馈的复现与处理

| 题号 | TanTeam 的体验 | 修改与开发组复验 |
|---|---|---|
| P3 | 输入长度限制了推导 | 课堂与首页本图提问支持 400 字和多行。400 字可发送，401 字[全文保留并显示超出量](promaic-retest-1224/long.png)。IT-P10、E2E-42 |
| P5 | 写极限和积分符号费力 | [快捷栏](promaic-retest-1224/math.png)按光标插入 lim、→、≠、∫、Δ、平方和根号，可对选中表达式加平方或根号。支持文字推导，暂未提供拍照识别、排版式公式编辑器或通用代数求解。UT-F05、UT-PEER02 |
| I2 | 分屏抽屉的账号与退出被截住，搜索提示显示不全 | [目录独立滚动，账号和退出固定](promaic-retest-1224/drawer.png)。分屏时[搜索框单独占一行](promaic-retest-1224/resources.png)。五种尺寸下核对按钮中心可点、文字宽度和键盘返回。E2E-41 |
| V3 | 笔记和复习页的空卡片样式不同 | [复习计划](promaic-retest-1224/review-empty.png)和[我的笔记](promaic-retest-1224/note-empty.png)使用同一个组件。在 1240 × 720 下核对圆角、阴影、按钮色和字号一致 |
| H1 | 快速回复时没观察到过程 | 发送后立即在操作行显示正在查找材料或准备在线讲解。收到回复就结束等待，不刻意放慢。保留[查看回答与依据](promaic-retest-1224/sent.png)入口 |
| H3 | 没找到中途停止操作 | [停止生成](promaic-retest-1224/online-stop.png)替换发送操作。本次公网取消后[草稿还在](promaic-retest-1224/online-after-stop.png)，刷新后回复为零。已保存才收到取消时明确提示如何撤回。取消先到时只重试取消。E2E-16、37、45 |
| H4 | 不同页面的按钮和清空范围不统一 | 两个空页面都用“打开我的课程”。[清空本轮对话](promaic-retest-1224/clear-confirm.png)说明影响范围，取消不删除问答，确认后保留作答。E2E-15、26 |
| H5 | 没看见空提交提示，过长内容被截断 | [空问题](promaic-retest-1224/blank.png)、[空邀请码](promaic-retest-1224/invite.png)、[未选选项](promaic-retest-1224/no-choice.png)在控件旁说明原因。超限不发送，删减后可继续。E2E-42 |
| H8 | 资料翻页受遮挡，单独提问也算进行中 | [课件页脚](promaic-retest-1224/material.png)留在弹窗可达位置。只提问时[未计入进行中](promaic-retest-1224/asked.png)，[提交预测才加一节](promaic-retest-1224/progress.png)。教师导出分列已打开与已作答，单独浏览的自学课不会压过临近截止的任务。IT-PEER01、UT-PEER03 |
| A4 | 急症和财务风险的提示相同 | [超出课堂范围或要求代答](promaic-retest-1224/restricted.png)可改问课内问题。[财务等专业咨询](promaic-retest-1224/finance.png)提示相应风险，[疑似急症](promaic-retest-1224/risk.png)给出中国大陆 120 求助指引。本次合成急症输入没有发出课堂提交请求。服务器另有前置检查。UT-PEER01、IT-PEER02 |
| A6 | 默认课包返回很快，未验证慢响应 | 在隔离环境让推理保持等待，5 秒后显示[继续等待或停止的说明](promaic-retest-1224/slow.png)。公网另测停止和再次提问。E2E-16 |
| A8 | Enter 发送后焦点跳到依据 | 保持在提问框。用 Tab 到“查看回答与依据”，按 Enter 定位，再按一次展开核对。Shift + Enter 换行。E2E-26、42、44 |

急症提示参考[北京市卫生健康委员会的胸痛急救指引](https://wjw.beijing.gov.cn/bmfw_20143/jkzs/jzjj/202211/t20221102_2850165.html)。风险识别采用课内规则，核对的是指定样例及其变体。

## 复测条件与证据

- **同尺寸对照**　修复前在本机构建、修复后在公网用 Chrome 159 的 820 × 686 视口复现。抽屉底边从距窗口顶部 778 像素移至 674 像素，搜索框宽度从 361 增到 745 像素。浏览器还覆盖 1024 × 600、667 × 375、375 × 667、320 × 568。首次发现功能的耗时仍需新用户计时。
- **随页提问**　9 节课复用 35 份课件，逐个走完 39 个使用位置。示例先写入可编辑草稿，用户确认后才发出。各位置均返回本课依据。课堂把回答中与[原文完全相同的句子](promaic-retest-1224/source.png)标出来，改写的部分保留原文供对照。
- **在线复核**　用临时自学账号启用在线讲解，点击停止后，服务端以 409 明确终止该次提交。重新提问时页面显示 [DeepSeek Flash 与讲义原文](promaic-retest-1224/evidence.png)，从发送到回答可见为 1.29 秒。这是一次观测。两个临时账号已停用。
- **自动化**　220 项单元与集成、73 项专项、45 项浏览器、2 项受保护入口测试通过。另用隔离 PostgreSQL 16 跑过 9 项数据库测试，并重复 33 项课堂浏览器测试。后者已包含在 45 项之内。[持续集成结果](https://github.com/LJHSTO/edu-promaic/actions/runs/51500934600)覆盖 Linux、Windows 与 Node.js 22、24。
- **发布**　新旧制品验签、备份隔离恢复 20 张表、切换后独立库和审计签名校验均通过。51 个公开资源与发布目录逐字节一致。视频分段请求返回 206。[结构化记录与 29 张截图的摘要](promaic-retest-1224/evidence.json)按来源区分公网课包、在线讲解、本地慢响应和空页面。

[单元用例](unit/测试用例.md) · [集成与浏览器用例](integration/测试用例.md) · [33 项复测提纲](交叉测试预检.md) · [下一组填写空表](ProMAICagent_demo_user_test.md)
