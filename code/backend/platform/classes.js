import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { catalog, lessonById } from '../../core_engine/tutor/curriculum.js';
import { accessCode, day, generateCode, id, requireRole } from './accounts.js';
import { requireThat, consume } from './store.js';

export const courseId = z.enum(catalog.map(item => item.id));
export const roomSelection = z.strictObject({ room: id });
export const newRoom = z.strictObject({
  name: z.string().trim().min(2).max(40).regex(/^[\p{L}\p{N}][\p{L}\p{N} .,·、()（）_\-—]{1,39}$/u)
});
export const roomInvite = roomSelection.extend({ action: z.enum(['rotate', 'disable']) });
export const enrollment = z.strictObject({ code: accessCode });
export const assignment = roomSelection.extend({
  lesson: courseId, action: z.enum(['publish', 'close']), due: z.number().int().positive().nullable().default(null)
});
export const selectTask = roomSelection.extend({ lesson: courseId });

export function ownedRoom(store, teacher, room) {
  requireRole(teacher, 'teacher');
  const result = store.get('SELECT * FROM rooms WHERE id=? AND owner=?', room, teacher.id);
  requireThat(result, '找不到这个班级。', 404);
  return result;
}

function roomInfo(store, row) {
  return store.open('room:' + row.id, row.detail);
}

function overview(store, row, teacher) {
  const { name, code } = roomInfo(store, row);
  const assignments = store.all('SELECT lesson,opened,due,closed FROM assignments WHERE room=? ORDER BY opened DESC', row.id);
  const room = { id: row.id, name, assignments };
  if (teacher) {
    room.code = code;
    room.size = store.get('SELECT count(*) n FROM members WHERE room=?', row.id).n;
  }
  return room;
}

export function myRooms(store, user) {
  const teacher = user.role === 'teacher';
  const query = teacher
    ? 'SELECT * FROM rooms WHERE owner=? ORDER BY created DESC'
    : 'SELECT r.* FROM rooms r JOIN members m ON r.id=m.room WHERE m.user=? ORDER BY m.joined DESC';
  return store.all(query, user.id).map(row => overview(store, row, teacher));
}

export function createRoom(store, teacher, { name }, now) {
  requireRole(teacher, 'teacher');
  requireThat(store.get('SELECT count(*) n FROM rooms WHERE owner=?', teacher.id).n < 50, '班级数已达上限。');
  const room = randomUUID();
  const code = generateCode(10);
  store.run('INSERT INTO rooms VALUES(?,?,?,?,?)', room, teacher.id, store.digest('join', code),
    store.seal('room:' + room, { name, code }), now);
  store.audit('class-created', room, now);
  return { room };
}

export function changeInvite(store, teacher, { room, action }, now) {
  const { name } = roomInfo(store, ownedRoom(store, teacher, room));
  const code = action === 'rotate' ? generateCode(10) : null;
  store.run('UPDATE rooms SET invite=?,detail=? WHERE id=?',
    code ? store.digest('join', code) : null, store.seal('room:' + room, { name, code }), room);
  store.audit('invite-' + action, room, now);
  return { room };
}

export function addMember(store, uid, code, now) {
  const row = store.get('SELECT id FROM rooms WHERE invite=?', store.digest('join', code));
  requireThat(row, '班级邀请码无效或已经停用。请向老师确认。', 404);
  requireThat(store.get('SELECT count(*) n FROM members WHERE room=?', row.id).n < 300, '班级已满，请联系老师。', 409);
  requireThat(store.get('SELECT count(*) n FROM members WHERE user=?', uid).n < 30, '加入的班级已达上限。', 409);
  const action = store.run('INSERT OR IGNORE INTO members VALUES (?,?,?)', row.id, uid, now);
  if (action.changes) store.audit('class-joined', uid, now);
  return { room: row.id };
}

export function joinRoom(store, user, { code }, now) {
  requireRole(user, 'student');
  consume(store, 'join/' + user.id, 15, 600_000, now);
  return addMember(store, user.id, code, now);
}

export function setAssignment(store, teacher, { room, lesson, due, action }, now) {
  ownedRoom(store, teacher, room);
  if (action === 'publish') {
    requireThat(due === null || (now < due && due < now + 2 * 365 * day), '请选未来两年内的截止时间。');
    store.run('INSERT INTO assignments VALUES (?,?,?,?,NULL) ON CONFLICT(room,lesson) DO UPDATE SET due=excluded.due, closed=NULL',
      room, lesson, now, due);
  } else {
    const result = store.run('UPDATE assignments SET closed=? WHERE room=? AND lesson=?', now, room, lesson);
    requireThat(result.changes, '该任务尚未发布。', 404);
    store.run('DELETE FROM lesson_watches WHERE room=? AND lesson=?', room, lesson);
  }
  store.audit('assignment-' + action, room, now);
  return { room, lesson };
}

export function checkAssignment(store, uid, room, lesson, now) {
  if (!room) return;
  const row = store.get('SELECT due,closed FROM assignments a JOIN members m ON m.room=a.room WHERE m.user=? AND a.room=? AND a.lesson=?',
    uid, room, lesson);
  requireThat(row, '尚未加入该班，或老师还没有发布这节课。', 403);
  requireThat(row.closed === null && (row.due === null || row.due > now), '该任务已截止。你仍可以查看记录或自主学习。', 409);
}

export function assignmentTitle(lesson) {
  return lessonById(lesson).title;
}
