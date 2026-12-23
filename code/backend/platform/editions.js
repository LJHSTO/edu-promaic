import { z } from 'zod';
import { selectTask, ownedRoom } from './classes.js';
import { lessonById } from '../../core_engine/tutor/curriculum.js';
import { reflection, correctComparison } from '../../core_engine/tutor/studio.js';
import { requireThat } from './store.js';
import { courseware } from './materials.js';
import { maskContacts } from '../../core_engine/learning_agent/guardrails.js';

export const editCourse = selectTask.extend({
  revision: z.number().int().min(0),
  version: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  compare: z.boolean(), question: z.string().trim().max(140),
  firstPage: z.number().int().min(0).max(15),
  action: z.enum(['save', 'publish'])
});

const standard = { revision: 0, compare: false, question: '', firstPage: 0 };
const record = (room, lesson) => 'edit:' + room + ':' + lesson;

export async function publication(store, room, lesson) {
  if (!room) return standard;
  const row = await store.get('SELECT content FROM studio WHERE room=? AND lesson=?', room, lesson);
  return row ? store.open(record(room, lesson), row.content).published : standard;
}

function version(store, room, lesson, editions) {
  return store.digest('studio-revision', JSON.stringify([room, lesson, editions]));
}

export async function courseEditor(store, teacher, data) {
  const { room, lesson } = data;
  await ownedRoom(store, teacher, room);
  const row = await store.get('SELECT content FROM studio WHERE room=? AND lesson=?', room, lesson);
  const editions = row ? store.open(record(room, lesson), row.content) : { published: standard, draft: null };
  const unit = lessonById(lesson);
  return { ...editions, version: version(store, room, lesson, editions), pages: courseware(lesson), contrast: reflection(unit), solution: correctComparison(unit, 0) ? 0 : 1 };
}

function checkDraft(current, data) {
  const { draft, published } = current;
  requireThat(published.revision === data.revision, '已有更新的课程版本，请刷新后继续。', 409);
  const unchanged = draft && data.action === 'publish' && draft.compare === data.compare
    && draft.firstPage === data.firstPage && draft.question === maskContacts(data.question);
  const matches = data.version ? current.version === data.version : !draft || unchanged;
  requireThat(matches, '草稿已在其他窗口更新。请先复制你的改动，再刷新查看最新草稿。', 409);
}

// Call inside the same transaction as a proposal decision.
export async function writeCourse(store, teacher, data, now) {
  const { room, lesson, compare, firstPage, question, action, revision } = data;
  const current = await courseEditor(store, teacher, data);
  checkDraft(current, data);
  requireThat(firstPage < current.pages.length, '请选择可用的起始课件。');
  requireThat(!/[<>]|https?:/iu.test(question.normalize('NFKC')), '请用普通文字输入讨论问题。');
  const clean = maskContacts(question);
  const text = clean === question.normalize('NFKC') ? question : clean;
  const next = { compare, firstPage, question: text, revision: revision + 1, updated: now };
  const value = action === 'save' ? { published: current.published, draft: next } : { published: next, draft: null };
  if (action === 'publish') {
    await store.run('INSERT INTO assignments VALUES(?,?,?,NULL,NULL) ON CONFLICT DO NOTHING', room, lesson, now);
  }
  await store.run('INSERT INTO studio VALUES(?,?,?) ON CONFLICT(room,lesson) DO UPDATE SET content=excluded.content', room, lesson, store.seal(record(room, lesson), value));
  await store.audit('lesson-' + action, room, now);
  return { ...value, version: version(store, room, lesson, value) };
}

export async function saveCourse(store, teacher, data, now) {
  return store.tx(() => writeCourse(store, teacher, data, now), ['lesson/' + data.room + '/' + data.lesson]);
}
