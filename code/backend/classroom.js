import { randomUUID } from 'node:crypto';
import { ActiveDecisionEngine } from '../core_engine/index.js';
import { createLearningAgent } from '../core_engine/learning_agent/agent.js';
import { projectLearningMemory } from '../core_engine/learning_agent/memory.js';
import { collectEvidence, predictionOptions } from '../core_engine/learning_agent/diagnosis.js';
import { validTopic } from '../core_engine/learning_agent/guardrails.js';
import { answerCourseQuestion } from '../core_engine/learning_agent/course-questions.js';
import { hintAt, lesson, questions } from './classroom-content.js';
import { isRecord, maximumSealedBytes, readBoundedFile, replacePrivateFile } from './classroom-protection.js';
import { resultsCsv, teacherView } from './teacher-records.js';

const actions = new Set(['redirect', 'predict', 'probe', 'dismiss-probe', 'answer', 'help', 'toggle-help', 'set-mode', 'defer', 'consult', 'clear-consultation']);
const modes = new Set(['auto', 'ask', 'manual']);
const eventFields = ['eventId', 'revision', 'action', 'choice', 'mode', 'topic', 'prediction', 'response', 'focus'];
const phases = new Set(['practice', 'verification', 'complete']);
const identifierPattern = /^[a-zA-Z0-9_-]{1,100}$/;
const pointValueMisconception = 'limit_equals_function_value';
const maxSessions = 500;
const maxEvents = 120;
const millisecondsPerDay = 86_400_000;

export class ClassroomError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function isSavedSession(session) {
  return isRecord(session)
    && typeof session.id === 'string'
    && Number.isSafeInteger(session.revision)
    && phases.has(session.phase)
    && isRecord(session.result)
    && Array.isArray(session.events)
    && session.events.length === session.revision
    && session.events.every(isRecord);
}

export function isSavedClassroom(classroom) {
  return isRecord(classroom)
    && typeof classroom.published === 'boolean'
    && Array.isArray(classroom.sessions)
    && classroom.sessions.every(isSavedSession);
}

function loadClassroom(filePath, protection) {
  const initial = { published: false, sessions: [] };
  if (!filePath) return initial;
  try {
    const saved = readBoundedFile(filePath, maximumSealedBytes);
    const classroom = protection ? protection.open(saved) : JSON.parse(saved);
    if (!isSavedClassroom(classroom)) throw new Error('课堂记录结构无效。');
    return classroom;
  } catch (error) {
    if (error.code === 'ENOENT') return initial;
    throw new Error('无法读取有效的课堂记录，请检查 CLASSROOM_FILE。', { cause: error });
  }
}

function saveClassroom(filePath, classroom, protection) {
  if (!filePath) return;
  const encoded = protection ? protection.seal(classroom) : JSON.stringify(classroom);
  if (Buffer.byteLength(encoded) > maximumSealedBytes) throw new ClassroomError(409, '课堂存储已达上限。');
  replacePrivateFile(filePath, encoded);
}

function newSession(startKey, owner, lastActivityAt) {
  return {
    id: randomUUID(),
    startKey,
    owner,
    lastActivityAt,
    revision: 0,
    phase: 'practice',
    helpEnabled: true,
    mode: 'auto',
    coaching: null,
    invitation: false,
    consultation: null,
    hint: null,
    currentLevel: 0,
    proactiveHints: 0,
    lastHintAt: null,
    feedback: null,
    result: {
      practiceAttempts: 0, usedHint: false, verificationAttempts: 0, firstPass: false, completed: false
    },
    events: []
  };
}

function publicQuestion(phase) {
  const question = questions[phase];
  if (!question) return null;
  return { id: question.id, prompt: question.prompt, choices: question.choices };
}

function projectSession(session) {
  const { id, revision, phase, helpEnabled, hint, feedback, result } = session;
  return structuredClone({
    id, revision, phase, question: publicQuestion(phase),
    helpEnabled: phase === 'practice' && helpEnabled, hint, feedback, result,
    mode: session.mode ?? 'auto', invitation: session.invitation ?? false,
    coaching: phase === 'practice' ? session.coaching ?? null : null,
    consultation: session.consultation ?? null, currentLevel: session.currentLevel
  });
}

function isIdentifier(value) {
  return typeof value === 'string' && identifierPattern.test(value);
}

function eventOptions(input) {
  const { action, topic, mode } = input;
  if (Object.keys(input).some(key => !eventFields.includes(key))) throw new ClassroomError(400, '课堂操作包含无关字段。');
  if (action === 'consult' ? !validTopic(topic) : topic !== undefined) {
    throw new ClassroomError(400, '请从本课的概念中选择提问主题。');
  }
  if (action === 'set-mode' ? !modes.has(mode) : mode !== undefined) {
    throw new ClassroomError(400, '请选择有效的提示方式。');
  }
  if (action === 'consult') return { topic };
  return action === 'set-mode' ? { mode } : {};
}

function studyOptions({ action, prediction, response, focus }) {
  if (action === 'redirect' ? !['point', 'domain'].includes(focus) : focus !== undefined) {
    throw new ClassroomError(400, '请选择要重新核对的概念。');
  }
  if (action === 'predict' ? !predictionOptions.includes(prediction) : prediction !== undefined) {
    throw new ClassroomError(400, '请选择图中点移动后的判断。');
  }
  if (action === 'probe' ? ![0, 1].includes(response) : response !== undefined) {
    throw new ClassroomError(400, '请选择本次小检查的选项。');
  }
  if (action === 'redirect') return { focus };
  if (action === 'predict') return { prediction };
  return action === 'probe' ? { response } : {};
}

function parseEvent(input) {
  if (!isRecord(input)) {
    throw new ClassroomError(400, '请提交课堂操作对象。');
  }
  const { eventId, revision, action } = input;
  if (!isIdentifier(eventId)) {
    throw new ClassroomError(400, '课堂操作编号须为 1 到 100 个字母、数字、横线或下划线。');
  }
  if (!Number.isSafeInteger(revision) || revision < 0) {
    throw new ClassroomError(400, '课堂会话版本须为非负整数。');
  }
  if (!actions.has(action)) throw new ClassroomError(400, '未知的课堂操作。');
  return { eventId, revision, action, choice: input.choice ?? null, ...eventOptions(input), ...studyOptions(input) };
}

function isDuplicate(session, event) {
  const previous = session.events.find(item => item.eventId === event.eventId);
  if (!previous) return false;
  if (eventFields.some(key => previous[key] !== event[key])) {
    throw new ClassroomError(409, '该操作编号已被使用，请刷新后重试。');
  }
  return true;
}

function verifyEvent(session, event) {
  if (event.revision !== session.revision) throw new ClassroomError(409, '会话已有更新，请刷新后重试。');
  if (session.phase === 'complete') throw new ClassroomError(409, '本轮课堂任务已完成。');
  if (session.phase === 'verification' && event.action !== 'answer') {
    throw new ClassroomError(409, '独立验证阶段仅接受答题。');
  }
  if (event.action === 'predict' && session.revision !== 0) throw new ClassroomError(409, '图像预测只在开始时提交一次。');
  if (['probe', 'dismiss-probe'].includes(event.action) && !session.coaching?.task) {
    throw new ClassroomError(409, '当前没有需要完成的小检查。');
  }
  verifyPracticeAction(session, event);
}

function verifyPracticeAction(session, event) {
  if (['defer', 'redirect'].includes(event.action) && !session.invitation) throw new ClassroomError(409, '当前没有待回应的提示邀请。');
  if (event.action === 'consult' && !session.helpEnabled) throw new ClassroomError(409, '请先恢复本题提示。');
  if (event.action === 'answer' && !questions[session.phase].choices.some(option => option.id === event.choice)) {
    throw new ClassroomError(400, '请选择当前题目的一个答案。');
  }
  if (event.action !== 'answer' && event.choice !== null) {
    throw new ClassroomError(400, '该操作无需提交答案。');
  }
}

function checkEventCapacity(session) {
  if (session.events.length >= maxEvents) throw new ClassroomError(409, '本轮记录已达上限，请开始新一轮。');
}

function feedback(session, type, message) {
  session.feedback = { type, message };
}

function activePlan(session, event) {
  if (!session.invitation) return null;
  const plan = session.coaching?.diagnosis;
  if (event.action !== 'redirect') return plan;
  if (!plan || event.focus === plan.focus) throw new ClassroomError(409, '请重新选择需要帮助的地方。');
  return { ...plan, code: 'LEARNER_CORRECTION', focus: event.focus };
}

function agentInput(session, event, now) {
  const memory = projectLearningMemory(session.events, event.misconception);
  return {
    phase: session.phase, helpEnabled: session.helpEnabled, courseVersion: lesson.id, memory,
    mode: session.mode, awaitingConsent: session.invitation,
    evidence: event.action === 'answer' ? collectEvidence(session.events, event) : null,
    acceptedPlan: activePlan(session, event),
    decisionContext: {
      consecutiveErrors: session.result.practiceAttempts,
      requestedHelp: ['help', 'redirect'].includes(event.action),
      interventionsUsed: session.proactiveHints,
      secondsSinceLastIntervention: session.lastHintAt === null ? null : Math.max(0, now - session.lastHintAt) / 1000,
      currentLevel: session.currentLevel,
      misconceptionType: memory.misconception
    }
  };
}

async function deliverHint(session, event, agent) {
  const now = Date.parse(event.at);
  const { hint, trace, activity } = await agent(agentInput(session, event, now));
  event.agent = trace;
  if (trace.outcome === 'invited') {
    session.invitation = true;
    session.coaching = { status: 'invited', diagnosis: trace.diagnosis };
    session.lastHintAt = now;
    session.proactiveHints += 1;
  }
  if (!hint) return false;
  if (session.invitation) event.acceptedInvitation = true;
  if (activity) event.activityId = activity.task.id;
  session.coaching = activity ? { ...activity, diagnosis: trace.diagnosis } : null;
  session.invitation = false;
  session.hint = { ...hint, trace };
  session.currentLevel = hint.level;
  session.lastHintAt = now;
  session.result.usedHint = true;
  if (event.action === 'answer') session.proactiveHints += 1;
  event.hintLevel = hint.level;
  return true;
}

async function checkProbe(session, event, agent) {
  const { task, step, diagnosis } = session.coaching;
  const now = Date.parse(event.at);
  const result = await agent({ ...agentInput(session, event, now), probe: { task, step, choice: event.response } });
  if (!result.activity) throw new ClassroomError(409, '这次检查未完成，请回到原题。');
  event.activityId = task.id;
  event.correct = result.activity.correct;
  event.nextActivityId = result.activity.task?.id ?? null;
  event.agent = result.trace;
  session.coaching = { ...result.activity, diagnosis };
  session.lastHintAt = now;
  session.hint = null;
  const messages = {
    withdraw: '小检查答对了。现在请回到原题，独立试一遍。',
    switch: '小检查还没答对。知点换了一种方式，帮你核对刚才的判断。',
    pause: '先停在这里。可以回到原题，或请老师一起看这一步。'
  };
  feedback(session, 'info', messages[result.activity.status]);
}

async function gradePractice(session, event, agent) {
  session.result.practiceAttempts += 1;
  if (event.correct) {
    session.phase = 'verification';
    clearAssistance(session);
    feedback(session, 'correct', '练习答对了。现在完成一道无提示的独立验证题。');
    return;
  }
  event.pattern = event.misconception === pointValueMisconception ? 'point' : 'gap';
  session.coaching = null;
  session.invitation = false;
  feedback(session, 'incorrect', '这个选项不正确，请再试一次。');
  await deliverHint(session, event, agent);
}

function gradeVerification(session, event) {
  session.result.verificationAttempts += 1;
  if (event.correct) {
    session.phase = 'complete';
    session.result.firstPass = session.result.verificationAttempts === 1;
    session.result.completed = true;
    feedback(session, 'correct', '独立验证答对了。');
    return;
  }
  feedback(session, 'incorrect', '这个选项不正确，请再试一次。');
}

function clearAssistance(session) {
  session.coaching = null;
  session.hint = null;
  session.invitation = false;
  session.consultation = null;
}

function toggleHelp(session, event) {
  session.helpEnabled = !session.helpEnabled;
  event.enabled = session.helpEnabled;
  clearAssistance(session);
  feedback(session, 'info', session.helpEnabled ? '已恢复本题提示。' : '已关闭本题提示。');
}

async function consult(session, event) {
  const { answer, trace } = await answerCourseQuestion({
    topic: event.topic, phase: session.phase, helpEnabled: session.helpEnabled
  });
  event.agent = trace;
  session.consultation = answer;
  if (!answer) {
    feedback(session, 'blocked', '本次没有找到可核对的课包内容。请换个主题，或向老师确认。');
    return;
  }
  session.lastHintAt = Date.parse(event.at);
  session.invitation = false;
  session.coaching = null;
  session.result.usedHint = true;
  feedback(session, 'info', '已找到相关课包内容，可展开核对出处。');
}

function updateAssistance(session, event) {
  if (event.action === 'toggle-help') return toggleHelp(session, event);
  if (event.action === 'clear-consultation') {
    session.consultation = null;
    feedback(session, 'info', '已清空当前问答。');
    return;
  }
  session.invitation = false;
  session.coaching = null;
  if (event.action === 'dismiss-probe') session.hint = null;
  if (['defer', 'dismiss-probe'].includes(event.action)) {
    session.lastHintAt = Date.parse(event.at);
    feedback(session, 'info', '可以继续自己试。需要时点“获取线索”。');
    return;
  }
  session.mode = event.mode;
  const labels = { auto: '根据作答适时引导', ask: '先问我', manual: '只在我求助时显示' };
  feedback(session, 'info', '已保存提示方式 · ' + labels[event.mode]);
}

function deliveryMessage(event, delivered) {
  if (!delivered) return '当前没有提供线索。';
  if (event.action === 'redirect') return '已按你的说明换了检查内容。';
  return event.activityId ? '先试试学伴给的小检查，原题可以随时继续。' : '已提供线索。';
}

async function applyEvent(session, input, agent, now) {
  const { phase } = session;
  const event = {
    ...input, phase, correct: null, misconception: null, hintLevel: null, at: new Date(now).toISOString()
  };
  if (event.action === 'predict') {
    event.correct = event.prediction === 'stable';
  } else if (event.action === 'probe') {
    await checkProbe(session, event, agent);
  } else if (event.action === 'answer') {
    event.correct = event.choice === questions[phase].answer;
    if (event.choice === questions[phase].pointValue) event.misconception = pointValueMisconception;
    if (phase === 'practice') await gradePractice(session, event, agent);
    else gradeVerification(session, event);
  } else if (['help', 'redirect'].includes(event.action)) {
    const delivered = await deliverHint(session, event, agent);
    feedback(session, 'info', deliveryMessage(event, delivered));
  } else if (event.action === 'consult') {
    await consult(session, event);
  } else {
    updateAssistance(session, event);
  }
  session.revision += 1;
  session.events.push(event);
}

function retentionDuration(days) {
  if (days === undefined) return;
  const duration = days * millisecondsPerDay;
  if (!Number.isSafeInteger(days) || days < 1 || !Number.isSafeInteger(duration)) {
    throw new TypeError('sessionRetentionDays 须为有效的正整数天数。');
  }
  return duration;
}

function validActivityTime(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;
}

function activityTime({ lastActivityAt, events }, now) {
  if (validActivityTime(lastActivityAt)) return lastActivityAt;
  let latest;
  for (const { at } of events) {
    if (typeof at !== 'string') return now;
    const time = Date.parse(at);
    if (!validActivityTime(time) || new Date(time).toISOString() !== at) return now;
    latest = Math.max(latest ?? time, time);
  }
  return latest ?? now;
}

function retainSessions(sessions, now, retention) {
  const retained = [];
  let updated = false;
  for (const session of sessions) {
    const lastActivityAt = activityTime(session, now);
    if (lastActivityAt <= now - retention) continue;
    if (session.lastActivityAt === lastActivityAt) retained.push(session);
    else {
      retained.push({ ...session, lastActivityAt });
      updated = true;
    }
  }
  return { retained, updated, removed: sessions.length - retained.length };
}

function createSessionStore({ filePath, protection, sessionRetentionDays, now, commitPruning }) {
  const retention = retentionDuration(sessionRetentionDays);
  let classroom = loadClassroom(filePath, protection);

  function commit(next) {
    saveClassroom(filePath, next, protection);
    classroom = next;
  }

  function sweepExpiredSessions(asOf = now()) {
    if (retention === undefined) return 0;
    const { retained, updated, removed } = retainSessions(classroom.sessions, asOf, retention);
    const persist = () => commit({ ...classroom, sessions: retained });
    if (removed) commitPruning(persist);
    else if (updated) persist();
    return removed;
  }

  function read(asOf) {
    sweepExpiredSessions(asOf);
    return classroom;
  }

  return { read, commit, sweepExpiredSessions };
}

function findSession(classroom, id, owner) {
  const session = classroom.sessions.find(item => item.id === id && item.owner === owner);
  if (!session) throw new ClassroomError(404, '未找到该课堂会话。');
  return session;
}

export function createClassroom({
  filePath, protection, sessionRetentionDays, sessionLimit = maxSessions, now = Date.now, commitPruning = persist => persist(),
  engine = new ActiveDecisionEngine(), agent = createLearningAgent({ engine, approvedFallback: hintAt })
} = {}) {
  const store = createSessionStore({ filePath, protection, sessionRetentionDays, now, commitPruning });
  const overview = () => ({ published: store.read().published, lesson, retentionDays: sessionRetentionDays ?? null });

  return {
    overview,
    sweepExpiredSessions: () => store.sweepExpiredSessions(),
    publish() {
      const classroom = store.read();
      if (!classroom.published) store.commit({ ...classroom, published: true });
      return { published: true, lesson };
    },
    createSession(startKey, owner) {
      if (startKey !== undefined && !isIdentifier(startKey)) {
        throw new ClassroomError(400, '开始课堂编号须为 1 到 100 个字母、数字、横线或下划线。');
      }
      const issuedAt = now();
      const classroom = store.read(issuedAt);
      if (!classroom.published) throw new ClassroomError(409, '课堂任务尚未发布。');
      if (startKey !== undefined) {
        const existing = classroom.sessions.find(session => session.startKey === startKey && session.owner === owner);
        if (existing) return projectSession(existing);
      }
      if (classroom.sessions.length >= sessionLimit) throw new ClassroomError(409, '课堂记录已达上限。');
      const session = newSession(startKey, owner, issuedAt);
      store.commit({ ...classroom, sessions: [...classroom.sessions, session] });
      return projectSession(session);
    },
    getSession(id, owner) {
      return projectSession(findSession(store.read(), id, owner));
    },
    forgetDemoSession(id, key) {
      const classroom = store.read();
      const session = findSession(classroom, id, undefined);
      if (protection || !isIdentifier(key) || key !== session.startKey) {
        throw new ClassroomError(403, '请从创建本轮练习的页面删除。');
      }
      store.commit({ ...classroom, sessions: classroom.sessions.filter(item => item !== session) });
      return { removed: true };
    },
    async submit(id, input, owner, cancelled = () => false) {
      const acceptedAt = now();
      const session = findSession(store.read(acceptedAt), id, owner);
      const event = parseEvent(input);
      if (isDuplicate(session, event)) return projectSession(session);
      verifyEvent(session, event);
      checkEventCapacity(session);
      const updated = structuredClone(session);
      await applyEvent(updated, event, agent, acceptedAt);
      if (cancelled() && ['help', 'redirect', 'consult'].includes(event.action)) {
        throw new ClassroomError(409, '已停止本次求助。');
      }
      const committedAt = now();
      const classroom = store.read(committedAt);
      const current = findSession(classroom, id, owner);
      if (isDuplicate(current, event)) return projectSession(current);
      verifyEvent(current, event);
      updated.lastActivityAt = Math.max(activityTime(current, committedAt), committedAt);
      const sessions = classroom.sessions.map(item => item.id === id ? updated : item);
      store.commit({ ...classroom, sessions });
      return projectSession(updated);
    },
    teacherOverview: query => teacherView(store.read(), query),
    teacherExport: status => resultsCsv(store.read().sessions, status)
  };
}
