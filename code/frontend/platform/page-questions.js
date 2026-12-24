// Reference the authored knowledge point and format. A teacher can change the opening page.
const examples = {
  'GH-01-K01': {
    slide: '这页里，什么叫一个输入对应一个输出？',
    worked: '这页里，两个输入能对应同一输出吗？',
    simulation: '改变输入时，怎样从图上读输出？',
    mindMap: '这页中，函数规则怎样把输入和输出连起来？'
  },
  'GH-01-K02': {
    slide: '这页图上的横坐标和纵坐标各表示什么？',
    worked: '这页里，怎么用输入和输出核对一个坐标点？',
    simulation: '拖动图上的点，怎样核对坐标和函数值？',
    mindMap: '这页中，坐标点和输入输出是什么关系？'
  },
  'GH-02-K01': {
    slide: '这页的数表里，为什么要看两侧？',
    worked: '这个例题里，点值和极限怎么分开看？',
    simulation: '实验里靠近分母为零的点时，为什么不能直接代入？',
    mindMap: '这页中，约分前后要保留什么条件？'
  },
  'GH-02-K02': {
    slide: '这页里，左极限和右极限怎么读？',
    worked: '这页里，为什么点值是 4，极限却是 2？',
    simulation: '实验里两侧高度不同时，能取平均吗？',
    mindMap: '这页里，左右极限和双侧极限有什么关系？'
  },
  'GH-02-K03': {
    slide: '这页中，判断连续要核对哪些条件？',
    worked: '这个例题里，为什么补点后还要看两侧？',
    simulation: '实验里只改点值能修复跳跃间断吗？',
    mindMap: '这页里，可去间断和跳跃间断有什么区别？'
  },
  'GH-03-K01': {
    slide: '这页为什么用割线斜率表示平均变化率？',
    simulation: '实验中，两点的间距为什么不能直接取零？',
    mindMap: '这页里，瞬时变化率和导数有什么关系？'
  },
  'GH-03-K02': {
    slide: '这页的切点高度和斜率分别表示什么？',
    simulation: '实验中，向左移动时位移怎么取符号？',
    mindMap: '这页中，切线为什么能做局部近似？'
  },
  'GH-04-K03': {
    slide: '这页里，怎么区分内层和外层？',
    simulation: '实验中，改变内层斜率会怎样影响复合变化率？',
    mindMap: '这页里，内层和外层的变化率为什么相乘？'
  },
  'GH-06-K01': {
    slide: '这页里，小矩形的宽和高各表示什么？',
    simulation: '实验里，增加分割数会怎样改变面积近似？',
    mindMap: '这页中，小矩形面积怎样累加成积分？'
  },
  'GH-06-K02': {
    slide: '这页中，流入和流出怎样算净变化？',
    simulation: '实验里横轴下方的量为什么带负号？',
    mindMap: '这页里，定积分与累积量有什么关系？'
  }
};

export function pageQuestion(page, lesson) {
  if (lesson === 'values' && page.kind === 'simulation') return '这页实验中，左右读数不一样就没有极限吗？';
  return examples[page.point]?.[page.kind];
}
