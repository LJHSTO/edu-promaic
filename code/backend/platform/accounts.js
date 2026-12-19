import { randomBytes, randomUUID, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { studioPreset } from '../../core_engine/tutor/studio.js';
import { z } from 'zod';
import { AppError, consume, requireThat } from './store.js';

export const hour = 3_600_000;
export const day = 24 * hour;
export const idleLimit = 2 * hour;
export const sessionLifetime = 7 * day;
export const id = z.string().uuid();
export const handle = z.string().trim().normalize('NFKC').toLowerCase().regex(/^[a-z][a-z0-9_.-]{3,31}$/);
const password = z.string().min(10).max(128).refine(value => /\p{L}/u.test(value) && /\d/.test(value) && !!value.trim());
export const accessCode = z.string().trim().max(64).transform(value => value.replace(/[\s-]/g, '').toUpperCase());
export const signUp = z.strictObject({
  handle, password, role: z.enum(['teacher', 'student']), code: accessCode, allowInference: z.boolean().default(false)
});
export const login = z.strictObject({ handle, password: z.string().min(1).max(128) });
export const recovery = z.strictObject({ handle, recovery: accessCode, password });
export const change = z.strictObject({ current: z.string().min(1).max(128), password });
export const preferences = z.strictObject({
  evidence: z.enum(['early', 'balanced', 'repeat']).default('balanced'),
  approach: z.enum(['hint', 'steps', 'worked']).default('hint'),
  surface: z.enum(['beside', 'panel']).default('panel'),
  after: z.enum(['resume', 'more', 'choose']).default('choose'),
  mode: z.enum(['auto', 'ask', 'manual', 'off']), allowInference: z.boolean(),
  memory: z.boolean(), pace: z.enum(['normal', 'more-time']), goal: z.enum(['course', 'review', 'independent'])
});
const derive = promisify(scrypt);
const cost = { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 };
const unauthorized = '账号或密码有误，请检查后重试。';
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const dummy = randomBytes(16).toString('hex') + ':' + randomBytes(32).toString('hex');
let inProgress = 0;

export function generateCode(length) {
  return Array.from({ length }, () => alphabet[randomInt(alphabet.length)]).join('');
}

export function issueCodes(store, count, now = Date.now(), lifetime = 30 * day) {
  requireThat(Number.isInteger(count) && count > 0 && count <= 100, '每次生成 1 至 100 个开班码。');
  return store.tx(() => Array.from({ length: count }, () => {
    const code = generateCode(20);
    store.run('INSERT INTO codes VALUES (?,?,?,NULL)', store.digest('teacher', code), now, now + lifetime);
    store.audit('teacher-code-created', code, now);
    return code;
  }));
}

async function hashSecret(value, salt = randomBytes(16).toString('hex')) {
  requireThat(inProgress < 4, '登录请求较多，请稍后再试。', 503);
  inProgress++;
  try {
    const bytes = await derive(value, salt, 32, cost);
    return salt + ':' + bytes.toString('hex');
  } finally {
    inProgress--;
  }
}

async function checkPassword(value, encoded) {
  const test = await hashSecret(value, encoded.split(':')[0]);
  return timingSafeEqual(Buffer.from(test), Buffer.from(encoded));
}

function getAccount(store, name) {
  return store.get('SELECT * FROM accounts WHERE handle=?', store.digest('handle', name));
}

function authorizeTeacher(store, code, now) {
  const changed = store.run('UPDATE codes SET used=? WHERE digest=? AND used IS NULL AND expires>?',
    now, store.digest('teacher', code), now).changes;
  requireThat(changed, '开班码无效、已使用或已过期。请向课程管理员领取新码。', 403);
}

function openSession(store, user, now) {
  const token = randomBytes(32).toString('base64url');
  store.run('DELETE FROM sessions WHERE token IN (SELECT token FROM sessions WHERE user=? ORDER BY seen DESC LIMIT -1 OFFSET 7)', user);
  store.run('INSERT INTO sessions VALUES (?,?,?,?)', store.digest('session', token), user, now, now + sessionLifetime);
  store.audit('login', user, now);
  return { token };
}

export function sessionAccount(store, value, now) {
  if (!value || !/^[\w-]{43}$/.test(value)) return null;
  const token = store.digest('session', value);
  const row = store.get('SELECT a.id,a.role,a.profile,s.seen FROM accounts a JOIN sessions s ON a.id=s.user WHERE s.token=? AND s.seen>? AND s.expires>?',
    token, now - idleLimit, now);
  if (!row) return null;
  if (now - row.seen >= 60_000) store.run('UPDATE sessions SET seen=? WHERE token=?', now, token);
  return { ...studioPreset(), ...store.open('account:' + row.id, row.profile), role: row.role, id: row.id };
}

export function saveProfile(store, account) {
  const { id, role, ...profile } = account;
  const result = store.run('UPDATE accounts SET profile=? WHERE id=? AND role=?', store.seal('account:' + id, profile), id, role);
  requireThat(result.changes, '账号已注销，请重新登录。', 401);
}

export function requireRole(user, role) {
  requireThat(user?.role === role, '该账号没有此项权限。', 403);
}

function freshProfile(data) {
  return {
    handle: data.handle, allowInference: data.allowInference, ...studioPreset(), mode: 'ask', goal: 'course', memory: true
  };
}

export async function register(store, data, join, now) {
  requireThat(!data.password.toLowerCase().includes(data.handle), '请使用不含账号的密码。');
  const hash = await hashSecret(data.password);
  return store.tx(() => {
    if (data.role === 'teacher') authorizeTeacher(store, data.code, now);
    requireThat(!getAccount(store, data.handle), '这个账号已被使用，请更换账号或直接登录。', 409);
    const uid = randomUUID();
    const backup = generateCode(24);
    store.run('INSERT INTO accounts VALUES (?,?,?,?,?,?,?)', uid, store.digest('handle', data.handle), data.role,
      hash, store.digest('recovery', backup), store.seal('account:' + uid, freshProfile(data)), now);
    if (data.role === 'student' && data.code) join(store, uid, data.code, now);
    store.audit('register-' + data.role, uid, now);
    return { ...openSession(store, uid, now), recovery: backup };
  });
}

function throttleLogin(store, name, now) {
  consume(store, 'signin/' + name, 8, 15 * 60_000, now);
}

function resetLogin(store, name) {
  store.run('DELETE FROM limits WHERE id=?', store.digest('quota', 'signin/' + name));
}

export async function signIn(store, data, now) {
  throttleLogin(store, data.handle, now);
  const account = getAccount(store, data.handle);
  const ok = await checkPassword(data.password, account?.hash ?? dummy);
  if (!ok || !account || getAccount(store, data.handle)?.hash !== account.hash) {
    store.audit('login-denied', data.handle, now);
    throw new AppError(401, unauthorized);
  }
  resetLogin(store, data.handle);
  return store.tx(() => openSession(store, account.id, now));
}

async function rotatePassword(store, record, password, now) {
  const next = await hashSecret(password);
  const backup = generateCode(24);
  return store.tx(() => {
    const change = store.run('UPDATE accounts SET hash=?,recovery=? WHERE id=? AND hash=?',
      next, store.digest('recovery', backup), record.id, record.hash);
    requireThat(change.changes, '安全信息已更改，请重新登录。', 409);
    store.run('DELETE FROM sessions WHERE user=?', record.id);
    store.audit('password-changed', record.id, now);
    return { ...openSession(store, record.id, now), recovery: backup };
  });
}

export function recover(store, data, now) {
  consume(store, 'recover/' + data.handle, 6, hour, now);
  const record = getAccount(store, data.handle);
  requireThat(record?.recovery === store.digest('recovery', data.recovery), '账号或恢复码有误。', 401);
  resetLogin(store, data.handle);
  return rotatePassword(store, record, data.password, now);
}

export async function changePassword(store, user, data, now) {
  const record = getAccount(store, user.handle);
  throttleLogin(store, user.handle, now);
  requireThat(await checkPassword(data.current, record.hash), '当前密码有误。', 403);
  resetLogin(store, user.handle);
  return rotatePassword(store, record, data.password, now);
}

export function signOut(store, user, token, all, now) {
  if (all) store.run('DELETE FROM sessions WHERE user=?', user.id);
  else store.run('DELETE FROM sessions WHERE token=?', store.digest('session', token));
  store.audit(all ? 'logout-all' : 'logout', user.id, now);
  return { token: '' };
}
