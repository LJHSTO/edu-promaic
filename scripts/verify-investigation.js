import { formulaGrid, outerGrid } from '../tests/eval/investigation-grid.js';

const outer = await outerGrid();
const varied = await formulaGrid();
console.log(JSON.stringify({
  task: '两组记录都吻合且至少存在一组可区分的合法输入时，预期建议实验。只比较按键操作，不评价人的掌握情况。',
  measures: 'depths 分别为无建议、一步、两步。always 每次都问，outerOnly 对两组数都判断 k=1 或 x=0，oneMove 仅搜索一步，agent 执行实际课堂离线决策。tp 正确提出，fp 多提，fn 漏提，tn 正确保留。',
  precision: '两个量各按课件显示的两位小数比较，使用不同实现检查路径合法性、终点、读数与最短步数。',
  outer, varied
}, null, 2));
