import { randomUUID } from 'node:crypto';
import { createStore } from '../../code/backend/platform/store.js';
import { createService } from '../../code/backend/platform/service.js';
import { issueCodes } from '../../code/backend/platform/accounts.js';

export const profile = { mode: 'ask', goal: 'course', pace: 'normal', allowInference: true, memory: true };

export async function testCourse({ infer, lesson = 'chain', store = createStore(), clock = Date.now } = {}) {
  const invoke = createService({ store, infer, clock });
  const password = randomUUID();
  const as = token => (path, body = {}) => invoke('/' + path, body, token);
  async function register(handle, role, code) {
    const { token } = await invoke('/register', { handle, password, role, code, allowInference: true });
    return as(token);
  }
  const teacher = await register('test_lecturer', 'teacher', (await issueCodes(store, 1, clock()))[0]);
  const { room } = await teacher('rooms/create', { name: '实验课联调' });
  const { code } = (await teacher('state')).rooms[0];
  const task = { lesson, room };
  await teacher('rooms/assign', { ...task, action: 'publish' });
  const student = await register('test_member', 'student', code);
  const again = async () => as((await invoke('/login', { handle: 'test_member', password })).token);
  const traces = () => teacher('teacher/operations', task);
  const begin = async (personal = false) => studySession(student, personal ? { ...task, room: null } : task);
  return { teacher, student, task, traces, store, again, begin, register, code, finish: () => store.close() };
}

export async function studySession(student, task) {
  let run = await student('study/start', task);
  const id = run.summary.id;
  const current = () => run;
  const send = (event, eventId = randomUUID(), revision = run.summary.revision) =>
    student('study/submit', { event, run: id, revision, eventId });
  const act = async (action, extra) => (run = await send({ action, ...extra }));
  const lab = async (action, extra) => (await act(action, { scene: 1, ...extra })).experiment;
  const set = async (pairs, consider = true) => {
    for (const input of pairs) await lab('labSample', { input });
    if (consider && run.experiment.pending) await lab('labConsider');
    return run.experiment;
  };
  if (!run.experiment) await lab('page');
  return { id, act, send, lab, set, current };
}
