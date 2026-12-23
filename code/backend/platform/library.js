import { z } from 'zod';
import { catalog } from '../../core_engine/tutor/curriculum.js';
import { courseId } from './classes.js';
import { id } from './accounts.js';
import { courseware } from './materials.js';
import { checkInProgress } from './return-checks.js';
import { requireThat } from './store.js';

export const collection = z.strictObject({ run: id.optional() });
export const bookmark = collection.extend({
  lesson: courseId, scene: z.number().int().min(0).max(15), pinned: z.boolean()
});

async function restrictSession(store, user, run) {
  if (!run) return;
  const row = await store.get('SELECT summary FROM runs WHERE id=? AND "user"=?', run, user.id);
  requireThat(row, '找不到你的学习记录。', 404);
  const { phase } = store.open('summary:' + run, row.summary);
  requireThat(phase !== 'verification' && !await checkInProgress(store, run), '完成独立作答后再打开课程资料。', 409);
}

export async function listLibrary(store, user, data) {
  await restrictSession(store, user, data.run);
  const saved = await store.all('SELECT resource FROM bookmarks WHERE "user"=? ORDER BY created DESC', user.id);
  const chapters = catalog.map(({ id, unit, title }) => ({ id, unit, title, pages: courseware(id) }));
  return { chapters, pins: saved.map(row => row.resource) };
}

export async function updatePin(store, user, data, now) {
  await restrictSession(store, user, data.run);
  const page = courseware(data.lesson)[data.scene];
  requireThat(page, '请选择已有的课件。');
  const resource = page.file;
  return store.tx(async () => {
    if (data.pinned) await store.run('INSERT INTO bookmarks VALUES (?,?,?) ON CONFLICT DO NOTHING', user.id, resource, now);
    else await store.run('DELETE FROM bookmarks WHERE "user"=? AND resource=?', user.id, resource);
    return { resource, pinned: data.pinned };
  });
}
