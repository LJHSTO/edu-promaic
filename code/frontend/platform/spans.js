import { box, details, h, p, tag, title } from './ui.js';
import { glyph } from './symbols.js';

export const nodes = {
  design_experiments: '搜索能区分算法的实验', choose_experiment: '选择试算或暂缓', verify_experiment: '核对试算与选路',
  read_class: '读取本课班情', choose_tool: '选择下一步', search_openmaic: '检索 OpenMAIC',
  preview_conditions: '计算条件对比', propose_lesson: '校验备课建议',
  understand: '核对解题思路', observe: '判断介入时机', retrieve: '查找课内依据', plan: '选择讲解方式',
  execute: '执行课堂工具', probe: '核对小检查', measure: '更新取样间隔'
};

const failures = {
  'off-topic': '问题没有覆盖指定概念',
  quota: '达到在线调用额度', capacity: '在线服务繁忙', timeout: '模型响应超时', slow: '模型响应超时',
  circuit: '在线服务暂时熔断', provider: '模型服务无响应', unavailable: '模型服务暂不可用',
  invalid: '参数不符合要求', unsupported: '材料不足', boundary: '提问未通过校验', check: '内容未通过校验',
  scope: '工具或材料超出范围', unfinished: '回复不完整', limit: '回复超长', repeated: '重复调用', cancelled: '已停止'
};

export const failureLabel = code => Object.hasOwn(failures, code) ? failures[code] : '未通过校验';
export const duration = ms => ms >= 1000 ? (ms / 1000).toFixed(2) + ' s' : ms.toLocaleString('zh-CN') + ' ms';
export function tokens(calls) {
  const measured = calls.filter(call => call.usage);
  const value = measured.reduce((n, call) => n + call.usage.input + call.usage.output, 0);
  return measured.length ? value.toLocaleString('zh-CN') + ' tokens' : '未报告用量';
}

export function spanList(steps, technical = false) {
  return h('ol', { class: 'agent-steps' }, steps.map(row => {
    const running = row.status === 'running';
    const ok = row.status === 'ok';
    const mark = running ? h('span', { class: 'spinner' }) : (ok ? glyph('check', 13) : '!');
    const name = nodes[row.name] ?? row.name;
    const time = running ? '处理中' : duration(row.ms);
    return h('li', { 'data-outcome': ok ? 'done' : row.status },
      h('span', { class: 'step-dot' }, mark),
      box('step-label', h('strong', {}, name), technical && h('code', {}, row.name),
        !running && !ok && h('small', {}, failureLabel(row.status))),
      h('small', { class: 'step-time' }, time));
  }));
}

function callDetails(call, i) {
  const method = call.protocol === 'tools' ? 'Function Calling' : 'JSON';
  const usage = call.usage ? '输入 ' + call.usage.input + ' · 输出 ' + call.usage.output + ' tokens' : '无用量数据';
  const label = call.result === 'ok' ? '已响应' : failureLabel(call.result);
  return box('call-info',
    box('apart', h('strong', {}, i + 1 + '. ' + (call.model ?? '模型网关')), h('small', {}, duration(call.ms))),
    p([method, label, call.attempted ? usage : '未发起推理'].join(' · '), 'muted'));
}

export function callList(trace) {
  return trace.calls.length ? details('模型请求与用量', trace.calls.map(callDetails))
    : p('这一步没有发起模型请求。', 'muted');
}

export function planTimeline(trace, live, model) {
  const steps = trace?.spans ?? live;
  const meta = model || (live ? '进行中' : '课包');
  const head = box('section-heading', title('执行过程'), tag(meta, model ? 'green' : ''));
  const info = trace && box('agent-duration', h('strong', {}, duration(trace.ms)),
    h('small', {}, trace.calls.length ? tokens(trace.calls) : '本地处理'));
  return box('card agent-timeline', head, info, spanList(steps), trace && callList(trace));
}
