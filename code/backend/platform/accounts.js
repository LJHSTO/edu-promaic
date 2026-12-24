import { randomBytes, randomUUID, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { studioPreset } from '../../core_engine/tutor/studio.js';
import { z } from 'zod';
import { activate, consumeProof, credentials, enrollment, inactive, issueBackups, saveCredentials, sealCredentials,
  securityFlags, validatePassword } from './identity.js';
import { AppError, consume, requireThat } from './store.js';

export const hour = 3_600_000;
export const day = 24 * hour;
export const idleLimit = hour / 2;
export const sessionLifetime = 7 * day;
export const id = z.string().uuid();
export const handle = z.string().trim().normalize('NFKC').toLowerCase().regex(/^[a-z][a-z0-9_.-]{3,31}$/);
const password = z.string().min(10).max(128).refine(value => /\p{L}/u.test(value) && /\d/.test(value) && !!value.trim());
export const accessCode = z.string().trim().max(64).transform(value => value.replace(/[\s-]/g, '').toUpperCase());
export const signUp = z.strictObject({
  handle, password, role: z.enum(['teacher', 'student']), code: accessCode, allowInference: z.boolean().default(false)
});
const proof = accessCode.optional();
const current = z.string().min(1).max(128);
export const login = z.strictObject({ handle, password: current, proof });
export const recovery = z.strictObject({ handle, recovery: accessCode, password, proof });
export const change = z.strictObject({ current, password, proof });
export const factorRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('setup'), current }),
  z.strictObject({ action: z.literal('enable'), ticket: z.string().max(1500), proof: z.string().trim().regex(/^\d{6}$/) }),
  z.strictObject({ action: z.enum(['renew', 'disable']), current, proof: accessCode })
]);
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
    const hash = salt + ':' + bytes.toString('hex');
    bytes.fill(0);
    return hash;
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

export async function sessionAccount(store, value, now, policy = 'classroom') {
  if (!value || !/^[\w-]{43}$/.test(value)) return null;
  const token = store.digest('session', value);
  const row = await store.get('SELECT a.id,a.handle,a.role,a.profile,a.created,a.hash,s.seen FROM accounts a JOIN sessions s ON a.id=s."user" WHERE s.token=? AND s.seen>? AND s.expires>?',
    token, now - idleLimit, now);
  if (!row) return null;
  const identity = credentials(store, row);
  if (inactive(identity, policy, now)) return null;
  const security = securityFlags(identity, row.role, policy, now);
  if (now - row.seen >= 60_000) await store.run('UPDATE sessions SET seen=? WHERE token=?', now, token);
  return { ...studioPreset(), ...store.open('account:' + row.id, row.profile), role: row.role, id: row.id, security };
}

export async function saveProfile(store, account) {
  const { id, role, ...profile } = account;
  delete profile.security;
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

export async function register(store, data, join, now, policy) {
  validatePassword(data.password, data.handle, policy);
  const verifier = await hashSecret(data.password);
  return store.tx(async () => {
    if (data.role === 'teacher') await authorizeTeacher(store, data.code, now);
    requireThat(!await getAccount(store, data.handle), '这个账号已被使用，请更换账号或直接登录。', 409);
    const uid = randomUUID();
    const backup = generateCode(24);
    const row = { id: uid, handle: store.digest('handle', data.handle), role: data.role };
    const hash = sealCredentials(store, row, { password: verifier, history: [], lastLogin: now, changed: now });
    await store.run('INSERT INTO accounts VALUES (?,?,?,?,?,?,?)', uid, row.handle, data.role,
      hash, store.digest('recovery', backup), store.seal('account:' + uid, freshProfile(data)), now);
    if (data.role === 'student' && data.code) await join(store, uid, data.code, now);
    await store.audit('register-' + data.role, uid, now);
    return { ...await openSession(store, uid, now), recovery: backup };
  }, ['register/' + store.digest('handle', data.handle)]);
}

async function throttleLogin(store, name, now) {
  try {
    await consume(store, 'signin/' + name, 5, 15 * 60_000, now);
  } catch (err) {
    if (err.status === 429) throw new AppError(429, '尝试次数过多，请在 15 分钟后再试。');
    throw err;
  }
}

async function resetLogin(store, name) {
  await store.run('DELETE FROM limits WHERE id=?', store.digest('quota', 'signin/' + name));
}

async function confirmed(store, data, now, policy) {
  await throttleLogin(store, data.handle, now);
  const row = await getAccount(store, data.handle);
  const record = row && credentials(store, row);
  const valid = await checkPassword(data.password, record?.password ?? dummy);
  requireThat(valid && record && !inactive(record, policy, now), unauthorized, 401);
  return { row, record };
}

async function latest(store, handle, password, now, policy) {
  const row = await getAccount(store, handle);
  const record = credentials(store, row);
  requireThat(record.password === password && !inactive(record, policy, now), '安全信息已更改，请重新登录。', 409);
  return { row, record };
}

async function challenge(store, data, now) {
  // A successful first step isn't a failed attempt. Bound repeated first steps separately.
  await consume(store, 'prompt/' + data.handle, 15, 15 * 60_000, now);
  await store.run('UPDATE limits SET count=count-1 WHERE id=? AND count>0', store.digest('quota', 'signin/' + data.handle));
  return { challenge: 'factor' };
}

function credentialTransaction(store, checked, data, now, policy, action) {
  return store.tx(async () => {
    const { row, record } = await latest(store, data.handle, checked.record.password, now, policy);
    return action(row, record);
  }, ['account/' + checked.row.id]);
}

export async function signIn(store, data, now, policy) {
  const checked = await confirmed(store, data, now, policy);
  return credentialTransaction(store, checked, data, now, policy, async (row, record) => {
    if (record.factor && !data.proof) return challenge(store, data, now);
    await consumeProof(store, row, record.factor, data, now);
    record.lastLogin = now;
    await saveCredentials(store, row, record);
    await resetLogin(store, data.handle);
    return openSession(store, row.id, now);
  });
}

async function rotateSession(store, row, now, event) {
  await store.run('DELETE FROM sessions WHERE "user"=?', row.id);
  await store.audit(event, row.id, now);
  return openSession(store, row.id, now);
}

async function newVerifier(record, data, policy) {
  validatePassword(data.password, data.handle, policy);
  const recent = policy === 'campus' ? record.history : [];
  for (const verifier of [record.password, ...recent]) {
    requireThat(!await checkPassword(data.password, verifier), '新密码与当前或近期密码相同，请换一个。');
  }
  return hashSecret(data.password);
}

async function rotatePassword(store, checked, data, now, policy) {
  if (checked.record.factor && !data.proof) return { challenge: 'factor' };
  const next = await newVerifier(checked.record, data, policy);
  const backup = generateCode(24);
  return credentialTransaction(store, checked, data, now, policy, async (row, record) => {
    if (data.recovery) requireThat(row.recovery === store.digest('recovery', data.recovery), '账号或恢复码有误。', 401);
    await consumeProof(store, row, record.factor, data, now);
    record.history = [record.password, ...record.history].slice(0, 4);
    record.password = next;
    record.lastLogin = record.changed = now;
    await saveCredentials(store, row, record);
    await store.run('UPDATE accounts SET recovery=? WHERE id=?', store.digest('recovery', backup), row.id);
    await resetLogin(store, data.handle);
    const session = await rotateSession(store, row, now, data.recovery ? 'password-recovered' : 'password-changed');
    return { ...session, recovery: backup };
  });
}

export async function recover(store, data, now, policy) {
  await consume(store, 'recover/' + data.handle, 6, hour, now);
  const row = await getAccount(store, data.handle);
  const record = row && credentials(store, row);
  requireThat(row?.recovery === store.digest('recovery', data.recovery) && !inactive(record, policy, now), '账号或恢复码有误。', 401);
  return rotatePassword(store, { row, record }, data, now, policy);
}

async function confirmCurrent(store, user, data, now, policy) {
  try {
    const checked = await confirmed(store, { handle: user.handle, password: data.current }, now, policy);
    requireThat(checked.row.id === user.id, '登录已失效。', 401);
    return checked;
  } catch (err) {
    if (err.status === 401) throw new AppError(403, '当前密码有误。');
    throw err;
  }
}

export async function changePassword({ store, user, now, policy }, data) {
  const checked = await confirmCurrent(store, user, data, now, policy);
  return rotatePassword(store, checked, { ...data, handle: user.handle }, now, policy);
}

async function alterFactor(ctx, data, row, record) {
  const { store, user, token, now } = ctx;
  if (data.action === 'enable') {
    requireThat(!record.factor, '验证器已经启用。', 409);
    record.factor = activate(store, row, user, token, data, now);
  } else {
    requireThat(record.factor, '请先启用验证器。', 409);
    await consumeProof(store, row, record.factor, { ...data, handle: user.handle }, now);
    if (data.action === 'disable') {
      requireThat(!user.security.required, '当前登录策略要求开启验证器。', 403);
      delete record.factor;
    }
  }
  const backups = record.factor && issueBackups(store, row, record.factor);
  await saveCredentials(store, row, record);
  const session = await rotateSession(store, row, now, 'factor-' + data.action);
  return { ...session, backups };
}

export async function factor(ctx, data) {
  const { store, user, token, now, policy } = ctx;
  await consume(store, 'factor/' + user.id, 10, 15 * 60_000, now);
  const checked = data.action === 'enable' ? null : await confirmCurrent(store, user, data, now, policy);
  return store.tx(async () => {
    requireThat(await ctx.current(), '登录已过期，请重新登录。', 401);
    const row = await getAccount(store, user.handle);
    const record = credentials(store, row);
    if (checked) requireThat(checked.record.password === record.password, '安全设置已修改，请重新登录。', 409);
    if (data.action === 'setup') {
      requireThat(!record.factor, '验证器已经启用。', 409);
      await store.audit('factor-setup', row.id, now);
      await resetLogin(store, user.handle);
      return enrollment(store, user, row, token, now);
    }
    const result = await alterFactor(ctx, data, row, record);
    await resetLogin(store, user.handle);
    return result;
  }, ['account/' + user.id]);
}

export async function signOut(store, user, token, all, now) {
  if (all) await store.run('DELETE FROM sessions WHERE "user"=?', user.id);
  else await store.run('DELETE FROM sessions WHERE token=?', store.digest('session', token));
  await store.audit(all ? 'logout-all' : 'logout', user.id, now);
  return { token: '' };
}
