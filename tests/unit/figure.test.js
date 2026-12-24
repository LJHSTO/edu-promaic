import { test } from 'node:test';
import assert from 'node:assert/strict';
import { figureAnswer, nearby } from '../../code/core_engine/learning_agent/figure.js';

test('UT-F01 主图的函数值、连续性与极限分别由当前状态计算', () => {
  for (let point = 1; point <= 5; point++) {
    assert.ok(figureAnswer('f(1) 是多少？', point).text.includes('是 ' + point));
    assert.match(figureAnswer('为什么极限不变？', point).text, /越接近 2/);
    assert.match(figureAnswer('这里连续吗？', point).text, point === 2 ? /在 x = 1 处连续/ : /可去间断点/);
  }
  assert.match(figureAnswer('把点移到 2 还会间断吗？', 4).text, /假设.*处连续/);
  assert.match(figureAnswer('移到 3 后呢，连续吗', 2).text, /假设.*可去间断/);
  assert.match(figureAnswer('去掉实心点还有极限吗', 2).text, /没有定义.*极限仍存在/);
});

test('UT-F02 图中取样值与解释一致，支持全角符号、换行和函数读数', () => {
  assert.deepEqual(nearby(2), { xLeft: '0.99', xRight: '1.01', left: '1.99', right: '2.01' });
  assert.match(figureAnswer('两侧读数怎么算？', 5, 3).text, /0.999.*1.999.*2.001/);
  assert.match(figureAnswer('ｆ（１．０１）是多少？', 3).text, /2.01/);
  assert.match(figureAnswer('空心点\n和橙点', 2).text, /重合/);
  assert.match(figureAnswer('你能做什么', 4).text, /点值/);
});

test('UT-F03 图外问题、无法支持的条件和敏感输入不编造答案，也不回显输入', () => {
  for (const q of ['明天的天气', 'f(x)=x² 时极限是多少', 'x 趋于 2 的极限呢', 'x=0 在这里连续吗', '把点移到 9 连续吗', '用泰勒定理求极限', '机器人是什么']) {
    assert.equal(figureAnswer(q, 4).block, 'missing', q);
  }
  const result = figureAnswer('电话 00000000000。极限是什么？', 4);
  assert.equal(result.block, 'private');
  assert.ok(!result.text.includes('0000000'));
  assert.equal(figureAnswer('请替我作答', 4).block, 'restricted');
  assert.equal(figureAnswer('股票怎么买', 4).block, 'risk');
  assert.equal(figureAnswer('x'.repeat(401), 4).block, 'length');
});

test('UT-F04 按当前点值回答口语短问，区分左右样本差和极限', () => {
  assert.match(figureAnswer('为什么不是4？', 4, 2).text, /4.*1\.99.*2\.01.*靠近 2/);
  assert.match(figureAnswer('不应该是五吗？', 5, 2).text, /5.*靠近 2/);
  assert.match(figureAnswer('为什么左右两边的读数不一样？', 5, 3).text, /相差 0\.002/);
});
test('UT-F05 读懂本图极限符号，不把其他趋近位置和积分当作本图查询', () => {
  for (const query of ['lim x→1 f(x)', 'x→1 时 f(x) 趋向哪里？', 'lim x→1 且 f(1)=4']) {
    assert.match(figureAnswer(query, 4, 2).text, /越接近 2/);
  }
  for (const query of ['lim x→2 f(x)', '∫ f(x) 和极限', 'lim x→1 x²']) {
    assert.equal(figureAnswer(query, 4, 2).block, 'missing');
  }
});
