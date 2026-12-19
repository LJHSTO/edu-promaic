import { z } from 'zod';
import { selectTask, ownedRoom } from './classes.js';
import { lessonById } from '../../core_engine/tutor/curriculum.js';
import { reflection, correctComparison } from '../../core_engine/tutor/studio.js';
import { requireThat } from './store.js';
import { courseware } from './materials.js';
import { maskContacts } from '../../core_engine/learning_agent/guardrails.js';

export const editCourse = selectTask.extend({
  revision: z.number().int().min(0),
  compare: z.boolean(), question: z.string().trim().max(140),
  firstPage: z.number().int().min(0).max(15),
  action: z.enum(['save', 'publish'])
});

const standard = { revision: 0, compare: false, question: '', firstPage: 0 };
const record = (room, lesson) => 'edit:' + room + ':' + lesson;

export function publication(store, room, lesson) {
  if (!room) return standard;
  const row = store.get('SELECT content FROM studio WHERE room=? AND lesson=?', room, lesson);
  return row ? store.open(record(room, lesson), row.content).published : standard;
}

export function courseEditor(store, teacher, data) {
  const { room, lesson } = data;
  ownedRoom(store, teacher, room);
  const row = store.get('SELECT content FROM studio WHERE room=? AND lesson=?', room, lesson);
  const editions = row ? store.open(record(room, lesson), row.content) : { published: standard, draft: null };
  const unit = lessonById(lesson);
  return { ...editions, pages: courseware(lesson), contrast: reflection(unit), solution: correctComparison(unit, 0) ? 0 : 1 };
}

export function saveCourse(store, teacher, data, now) {
  const { room, lesson, compare, firstPage, question, action, revision } = data;
  return store.tx(() => {
    const { published, pages } = courseEditor(store, teacher, data);
    requireThat(published.revision === revision, '已有更新的课程版本，请刷新后继续。', 409);
    requireThat(firstPage < pages.length, '请选择可用的起始课件。');
    requireThat(!/[<>]|https?:/iu.test(question), '请用普通文字输入讨论问题。');
    const next = { compare, firstPage, question: maskContacts(question), revision: revision + 1, updated: now };
    const value = action === 'save' ? { published, draft: next } : { published: next, draft: null };
    if (action === 'publish') {
      store.run('INSERT OR IGNORE INTO assignments VALUES(?,?,?,NULL,NULL)', room, lesson, now);
    }
    store.run('INSERT OR REPLACE INTO studio VALUES(?,?,?)', room, lesson, store.seal(record(room, lesson), value));
    store.audit('lesson-' + action, room, now);
    return value;
  });
}
