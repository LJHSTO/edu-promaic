# 单元测试用例

[七列用例表](../../../tests/unit/测试用例.md) · [测试代码](../../../tests/unit/) · [质量与覆盖率](../../software/code_quality.md)

[课程大纲](https://github.com/bettermorn/IntelligentSWEPractice#课程大纲)将用例文档列在 `docs/tests/unit`，仓库结构将可执行测试放在 `tests/unit`。本页链接到同一份用例表。67 行说明关键行为，自动化测试还会按不同输入重复断言。

[本次新增的 11 条主动实验单元用例](../../../tests/unit/experiment.test.js)和[2 条独立评估](../../../tests/eval/investigation.test.js)覆盖学生改数、限制变量、控制模型工具与最小步数。[两类对照](../../../tests/investigation/README.md)保留手写条件打平和一步搜索足够的情形。

| 设计方法 | 用例 | 复验目标 |
|---|---|---|
| 等价类 | UT-P07 | 越界来源、直接报答案和无效工具不能进入课堂 |
| 边界值 | UT-P01、UT-F04 | 九课题目可复现，图形解释随点值和步长变化 |
| 判定表 | UT-P03、UT-M10 | 分开核对选择、理由和把握程度，引用与否定不触发误判 |
| 组合测试 | UT-B05–07 | 数值和理由换序、同组并列和旧版回访结果 |
| 场景法 | UT-P02、UT-P05、UT-P06 | 发邀请，学生更正或拒绝，小检查结束后把题目交还学生 |

在仓库根目录安装依赖，运行 `npm run test:unit`。只看学生主动核对时，可运行下面的命令。

```sh
node --test --test-name-pattern='UT-P0[2356]' tests/unit/tutor-platform.test.js
```

[集成与课堂测试](../integration/README.md) · [课程报告](../../report.md)
