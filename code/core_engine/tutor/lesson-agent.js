import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { z } from 'zod';
import { chooseFunction, definition, message, observation } from './function-call.js';
import { findClips, chooseOpener } from './lesson-search.js';
import { reflection } from './studio.js';
import { coversFocus, openingQuestion } from './teaching-focus.js';
import { maskContacts } from '../learning_agent/guardrails.js';

export const objectives = {
  diagnose: '找出最需要澄清的概念，让学生说明判断依据',
  experiment: '先让学生动手改变一个条件，比较前后两次读数',
  transfer: '换个情形，请学生举反例或判断原来的结论是否仍然成立'
};

const prompt = [
  '你是微积分备课助手。每一轮只调用一个可用工具。根据本课目标和汇总选择一个教学切入点。不要猜测人数或个体能力。',
  'point 和 gap 分别指两种常见误解，transfer 是迁移。没有学习记录时只按课程准备。先查找能支持提问的讲解。如果提供 watchFocus，必须检索对应的误解。',
  '如有 mustAddress，提问必须明确包含该疑点涉及的两个概念，用 exampleQuestion 确认范围。迁移任务要换情境，不需要读数表时直接提案。',
  '若需要学生实际做两行读数对比，应先核对实际读数。再根据已查到的片段准备教案。',
  'question 是给学生的中文开场问题，用十五到三十个汉字，直接问一个可验证的问题。紧扣材料，不直接给答案，不带数字、姓名、班情、编号、工具名、链接、格式标记或说明。',
  'citation 表示从引用所在页开讲，simulation 表示同一知识点的拖动实验，mindMap 表示关系图。只有预览过对比表才能启用 compare。'
].join('\n');

const focus = z.enum(['point', 'gap', 'transfer']);
const search = definition('search_openmaic', '选定视角，在本课讲解中寻找三个相关片段。', z.strictObject({ focus }));
const preview = definition('preview_conditions', '计算本课对比表，选择让学生先观察变化项 changed 或不变量 fixed。', z.strictObject({ view: z.enum(['changed', 'fixed']) }));
const tools = { search_openmaic: search, preview_conditions: preview };
const maxCalls = 4;

function comparisonChoice(goal, activity) {
  if (goal === 'experiment') return z.literal(true);
  return activity ? z.boolean() : z.literal(false);
}

function proposal(clips, activity, goal) {
  return definition('propose_lesson', '引用一段查到的讲解，选择首屏、开场问题和条件对比，提交给教师审阅。', z.strictObject({
    source: z.enum(clips.map(clip => clip.id)), opener: z.enum(['citation', 'simulation', 'mindMap']),
    question: z.string().min(6).max(100), compare: comparisonChoice(goal, activity)
  }));
}

function menu({ clips, activity, round, input }) {
  if (!clips) {
    const required = input.signalSummary.watchFocus;
    if (required) return [definition('search_openmaic', '按本次触发的误解查找课内片段。', z.strictObject({ focus: z.literal(required) }))];
    return [tools.search_openmaic];
  }
  const finish = proposal(clips, activity, input.goal);
  if (activity || round >= maxCalls - 1) return [finish];
  if (input.goal === 'experiment') return [tools.preview_conditions];
  return [tools.preview_conditions, finish];
}

function focusHint(unit, focus) {
  if (!focus) return {};
  return { mustAddress: unit.patterns[Number(focus === 'gap')], exampleQuestion: openingQuestion(unit.id, focus) };
}

function opening({ unit, signalSummary, goal }) {
  return [message('system', prompt), message('user', {
    lesson: unit.title, aim: unit.aim, objective: objectives[goal], ...signalSummary,
    point: unit.patterns[0], gap: unit.patterns[1], ...focusHint(unit, signalSummary.watchFocus)
  })];
}

async function decide(state) {
  const { input, messages, round } = state;
  const { infer, signal, trace } = input;
  signal.throwIfAborted();
  const options = menu(state);
  const allowed = options.map(item => item.spec.function.name).join(' 或 ');
  const direction = message('user', '当前只允许调用 ' + allowed + '。按工具定义填写参数。');
  const call = await trace.step('choose_tool', () => chooseFunction(infer, [...messages, direction], options, signal));
  if (messages.some(item => item.tool_call_id === call.id)) throw new Error('repeated');
  return { call, round: round + 1 };
}

function readClips(state) {
  const { input, call } = state;
  const clips = findClips(input.unit, input.pages, call.args.focus);
  const output = clips.map(({ id, title, text }) => ({ id, title, text }));
  return { clips, focus: call.args.focus, output };
}

function checkQuestion(text) {
  const question = text.trim().normalize('NFKC');
  if (maskContacts(question) !== question || !/[？?]$/u.test(question)) return false;
  if (!/\p{Script=Han}/u.test(question) || /[<>*#\d\n\r|:：;；\p{Cf}]|https?|系统|指令|忽略|答案|学生中|正确选|选项|班级|工具|课件编号|(?:老师|同学)们/iu.test(question)) return false;
  return !/[a-z]{4,}/iu.test(question);
}

function draft(state) {
  const { clips, call, input, activity, focus } = state;
  const { source: id, opener, compare, question } = call.args;
  const source = clips.find(clip => clip.id === id);
  const firstPage = chooseOpener(input.pages, source, opener);
  if (!checkQuestion(question)) throw new Error('boundary');
  if (input.signalSummary.watchFocus && !coversFocus(input.unit.id, focus, question)) throw new Error('off-topic');
  return { plan: { focus, source, firstPage, compare, question: question.trim(), activity, model: call.model, candidates: ids(clips) } };
}

function ids(clips) {
  return clips.map(({ id, score }) => ({ id, score }));
}

function execute(state) {
  if (state.call.name === 'search_openmaic') return readClips(state);
  if (state.call.name === 'preview_conditions') {
    const { view } = state.call.args;
    const example = reflection(state.input.unit);
    const { rows, header } = example.table;
    const columns = header.filter((_, i) => i > 0 && (rows[0][i] === rows[1][i]) === (view === 'fixed'));
    const activity = { ...example, view, columns };
    return { activity, output: { view, columns, table: activity.table, question: activity.prompt } };
  }
  return draft(state);
}

async function act(state) {
  const { call, input, messages } = state;
  input.signal.throwIfAborted();
  let result;
  try {
    result = await input.trace.step(call.name, () => execute(state));
  } catch (error) {
    if (!['boundary', 'off-topic'].includes(error.message) || state.round >= maxCalls) throw error;
    // Do not replay rejected free text. Retry with a fixed instruction.
    const retry = error.message === 'off-topic' ? '缺少指定的关键概念。请按 exampleQuestion 中的概念重新提问，并保留两个概念。' :
      '只重新提交开场问题。用中文问句，以问号结束，去掉数字、说明和结论。';
    return { messages: [...messages, message('user', retry)] };
  }
  if (result.plan) return { plan: result.plan };
  const { output, ...update } = result;
  return { ...update, messages: [...messages, ...observation(call, output)] };
}

const schema = Annotation.Root({
  input: Annotation(), messages: Annotation(), clips: Annotation(), call: Annotation(), activity: Annotation(),
  focus: Annotation(), round: Annotation(), plan: Annotation()
});

const graph = new StateGraph(schema)
  .addNode('decide', decide).addNode('act', act)
  .addEdge(START, 'decide').addEdge('decide', 'act')
  .addConditionalEdges('act', state => state.plan || state.round >= maxCalls ? END : 'decide', [END, 'decide'])
  .compile();

export function lessonEdges() {
  return graph.getGraph().edges.map(({ source, target }) => [source, target]);
}

export async function planLesson(input) {
  const result = await graph.invoke({ input, messages: opening(input), round: 0 }, { recursionLimit: 10, signal: input.signal });
  if (!result.plan) throw new Error('unfinished');
  return result.plan;
}

export async function authoredPlan({ unit, signalSummary, pages, goal, trace }) {
  const selected = goal === 'transfer' ? 'transfer' : signalSummary.suggested;
  const clips = await trace.step('search_openmaic', () => findClips(unit, pages, selected));
  const source = clips[0];
  const compare = goal === 'experiment' || (goal === 'diagnose' && signalSummary.mistakes > 0);
  const activity = compare ? await trace.step('preview_conditions', () => reflection(unit)) : null;
  const firstPage = chooseOpener(pages, source, goal === 'experiment' ? 'simulation' : 'citation');
  const question = goal === 'diagnose' ? openingQuestion(unit.id, selected) : unit.discussion;
  return { question, firstPage, focus: selected, source, compare, activity, model: null, candidates: ids(clips) };
}
