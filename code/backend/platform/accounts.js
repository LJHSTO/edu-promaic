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
const waiting = [];

// Keep at most four memory-intensive scrypt computations active, even during classroom sign-in.
async function acquireSlot() {
  if (inProgress < 4) {
    inProgress++;
    return;
  }
  const message = '登录请求较多，请稍后再试。';
  requireThat(waiting.length < 32, message, 503);
  await new Promise((resolve, reject) => {
    const next = () => { clearTimeout(timer); resolve(); };
    const timer = setTimeout(() => {
      waiting.splice(waiting.indexOf(next), 1);
      reject(new AppError(503, message));
    }, 12_000);
    waiting.push(next);
  });
}

function releaseSlot() {
  const next = waiting.shift();
  if (next) next();
  else inProgress--;
}

export function generateCode(length) {
  return Array.from({ length }, () => alphabet[randomInt(alphabet.length)]).join('');
}

export async function issueCodes(store, count, now = Date.now(), lifetime = 30 * day) {
  requireThat(Number.isInteger(count) && count > 0 && count <= 100, '每次生成 1 至 100 个开班码。');
  return store.tx(async () => {
    const codes = [];
    for (let i = 0; i < count; i++) {
      const code = generateCode(20);
      await store.run('INSERT INTO codes VALUES (?,?,?,NULL)', store.digest('teacher', code), now, now + lifetime);
      await store.audit('teacher-code-created', code, now);
      codes.push(code);
    }
    return codes;
  });
}

async function hashSecret(value, salt = randomBytes(16).toString('hex')) {
  await acquireSlot();
  try {
    const bytes = await derive(value, salt, 32, cost);
    return salt + ':' + bytes.toString('hex');
  } finally {
    releaseSlot();
  }
}

async function checkPassword(value, encoded) {
  const test = await hashSecret(value, encoded.split(':')[0]);
  return timingSafeEqual(Buffer.from(test), Buffer.from(encoded));
}

function getAccount(store, name) {
  return store.get('SELECT * FROM accounts WHERE handle=?', store.digest('handle', name));
}

async function authorizeTeacher(store, code, now) {
  const changed = (await store.run('UPDATE codes SET used=? WHERE digest=? AND used IS NULL AND expires>?',
    now, store.digest('teacher', code), now)).changes;
  requireThat(changed, '开班码无效、已使用或已过期。请向课程管理员领取新码。', 403);
}

async function openSession(store, user, now) {
  const token = randomBytes(32).toString('base64url');
  await store.run('DELETE FROM sessions WHERE token IN (SELECT token FROM sessions WHERE "user"=? ORDER BY seen DESC LIMIT 2147483647 OFFSET 7)', user);
  await store.run('INSERT INTO sessions VALUES (?,?,?,?)', store.digest('session', token), user, now, now + sessionLifetime);
  await store.audit('login', user, now);
  return { token };
}

export async function sessionAccount(store, value, now) {
  if (!value || !/^[\w-]{43}$/.test(value)) return null;
  const token = store.digest('session', value);
  const row = await store.get('SELECT a.id,a.role,a.profile,s.seen FROM accounts a JOIN sessions s ON a.id=s."user" WHERE s.token=? AND s.seen>? AND s.expires>?',
    token, now - idleLimit, now);
  if (!row) return null;
  if (now - row.seen >= 60_000) await store.run('UPDATE sessions SET seen=? WHERE token=?', now, token);
  return { ...studioPreset(), ...store.open('account:' + row.id, row.profile), role: row.role, id: row.id };
}

export async function saveProfile(store, account) {
  const { id, role, ...profile } = account;
  const result = await store.run('UPDATE accounts SET profile=? WHERE id=? AND role=?', store.seal('account:' + id, profile), id, role);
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
  return store.tx(async () => {
    if (data.role === 'teacher') await authorizeTeacher(store, data.code, now);
    requireThat(!await getAccount(store, data.handle), '这个账号已被使用，请更换账号或直接登录。', 409);
    const uid = randomUUID();
    const backup = generateCode(24);
    await store.run('INSERT INTO accounts VALUES (?,?,?,?,?,?,?)', uid, store.digest('handle', data.handle), data.role,
      hash, store.digest('recovery', backup), store.seal('account:' + uid, freshProfile(data)), now);
    if (data.role === 'student' && data.code) await join(store, uid, data.code, now);
    await store.audit('register-' + data.role, uid, now);
    return { ...await openSession(store, uid, now), recovery: backup };
  }, ['register/' + store.digest('handle', data.handle)]);
}

async function throttleLogin(store, name, now) {
  await consume(store, 'signin/' + name, 8, 15 * 60_000, now);
}

async function resetLogin(store, name) {
  await store.run('DELETE FROM limits WHERE id=?', store.digest('quota', 'signin/' + name));
}

export async function signIn(store, data, now) {
  await throttleLogin(store, data.handle, now);
  const account = await getAccount(store, data.handle);
  const ok = await checkPassword(data.password, account?.hash ?? dummy);
  if (!ok || !account) {
    await store.audit('login-denied', data.handle, now);
    throw new AppError(401, unauthorized);
  }
  return store.tx(async () => {
    requireThat((await getAccount(store, data.handle))?.hash === account.hash, unauthorized, 401);
    await resetLogin(store, data.handle);
    return openSession(store, account.id, now);
  }, ['account/' + account.id]);
}

async function rotatePassword(store, record, password, now) {
  const next = await hashSecret(password);
  const backup = generateCode(24);
  return store.tx(async () => {
    const change = await store.run('UPDATE accounts SET hash=?,recovery=? WHERE id=? AND hash=?',
      next, store.digest('recovery', backup), record.id, record.hash);
    requireThat(change.changes, '安全信息已更改，请重新登录。', 409);
    await store.run('DELETE FROM sessions WHERE "user"=?', record.id);
    await store.audit('password-changed', record.id, now);
    return { ...await openSession(store, record.id, now), recovery: backup };
  }, ['account/' + record.id]);
}

export async function recover(store, data, now) {
  await consume(store, 'recover/' + data.handle, 6, hour, now);
  const record = await getAccount(store, data.handle);
  requireThat(record?.recovery === store.digest('recovery', data.recovery), '账号或恢复码有误。', 401);
  await resetLogin(store, data.handle);
  return rotatePassword(store, record, data.password, now);
}

export async function changePassword(store, user, data, now) {
  const record = await getAccount(store, user.handle);
  await throttleLogin(store, user.handle, now);
  requireThat(await checkPassword(data.current, record.hash), '当前密码有误。', 403);
  await resetLogin(store, user.handle);
  return rotatePassword(store, record, data.password, now);
}

export async function signOut(store, user, token, all, now) {
  if (all) await store.run('DELETE FROM sessions WHERE "user"=?', user.id);
  else await store.run('DELETE FROM sessions WHERE token=?', store.digest('session', token));
  await store.audit(all ? 'logout-all' : 'logout', user.id, now);
  return { token: '' };
}
