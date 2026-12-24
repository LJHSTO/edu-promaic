import { randomBytes } from 'node:crypto';
import { Secret, TOTP } from 'otpauth';
import { encode } from 'uqr';
import { AppError, requireThat } from './store.js';

const term = 90 * 86_400_000;
const lifetime = 5 * 60_000;
const rejected = '验证码无效、已使用或已过期。请等下一组动态码，或使用未用过的备用码。';

export function authPolicy(value = 'classroom') {
  requireThat(['classroom', 'teachers', 'campus'].includes(value), '账号策略配置有误。');
  return value;
}

// The credential column used to hold one scrypt verifier. Read that exact
// format until the next successful login. New records never share a field
// with learning preferences, exports or model context.
export function credentials(store, row) {
  if (/^[0-9a-f]{32}:[0-9a-f]{64}$/.test(row.hash)) return { password: row.hash, changed: row.created, history: [] };
  const record = store.open('credential:' + row.id, row.hash);
  requireThat(record.handle === row.handle && record.role === row.role, '账号信息校验失败。', 503);
  return record;
}

export function sealCredentials(store, row, record) {
  return store.seal('credential:' + row.id, { ...record, handle: row.handle, role: row.role });
}

export async function saveCredentials(store, row, record) {
  const change = await store.run('UPDATE accounts SET hash=? WHERE id=? AND hash=?',
    sealCredentials(store, row, record), row.id, row.hash);
  requireThat(change.changes, '安全设置已更新，请重新登录。', 409);
}

export function inactive(record, policy, now) {
  return Boolean(record.disabled) || (policy === 'campus' && record.lastLogin != null && now - Math.max(record.lastLogin, record.reactivated ?? 0) >= term);
}

export function securityFlags(record, role, policy, now) {
  const required = policy === 'campus' || (policy === 'teachers' && role === 'teacher');
  const enabled = Boolean(record.factor);
  const reset = policy === 'campus' && now - record.changed >= term;
  const clearance = role === 'teacher' ? (record.noExport ? 1 : 2) : 0;
  return { required, enabled, clearance, remaining: record.factor?.backups.length ?? 0, reset, restricted: reset || (required && !enabled) };
}

export function validatePassword(password, handle, policy) {
  requireThat(!password.toLowerCase().includes(handle), '请使用不含账号的密码。');
  if (policy !== 'campus') return;
  const classes = [/\p{Ll}/u, /\p{Lu}/u, /\d/u, /[^\p{L}\d\s]/u].filter(rule => rule.test(password));
  requireThat(password.length >= 12 && classes.length >= 3, '当前策略要求至少 12 位，包含大写字母、小写字母、数字、符号中的三类。');
}

function authenticator(seed, handle) {
  return new TOTP({ issuer: 'Edu ProMAIC', label: handle, algorithm: 'SHA256', period: 30, digits: 6,
    secret: Secret.fromBase32(seed) });
}

function acceptToken(factor, handle, token, now) {
  const totp = authenticator(factor.seed, handle);
  const delta = totp.validate({ token, timestamp: now, window: 1, afterCounter: factor.counter });
  requireThat(delta !== null, rejected, 403);
  factor.counter = totp.counter({ timestamp: now }) + delta;
}

function binding(store, token) {
  return 'activation:' + store.digest('session', token);
}

export function enrollment(store, user, row, token, now) {
  const seed = new Secret({ size: 32 }).base32;
  const payload = { seed, id: row.id, version: store.digest('activation', row.hash), expires: now + lifetime };
  const ticket = store.seal(binding(store, token), payload);
  const qr = encode(authenticator(seed, user.handle).toString(), { ecc: 'M', border: 4 });
  return { ticket, seed, matrix: qr.data.map(line => line.map(Number).join('')) };
}

export function activate(store, row, user, token, data, now) {
  const expired = '这次设置已失效，请重新开始验证器设置。';
  let enrollment;
  try {
    enrollment = store.open(binding(store, token), data.ticket);
  } catch {
    throw new AppError(403, expired);
  }
  requireThat(enrollment.id === user.id && enrollment.expires > now &&
    enrollment.version === store.digest('activation', row.hash), expired, 403);
  const factor = { seed: enrollment.seed, counter: null, backups: [] };
  acceptToken(factor, user.handle, data.proof, now);
  return factor;
}

function backupDigest(store, id, value) {
  return store.digest('backup/' + id, value);
}

export function issueBackups(store, row, factor) {
  const codes = Array.from({ length: 8 }, () => randomBytes(10).toString('hex').toUpperCase());
  factor.backups = codes.map(code => backupDigest(store, row.id, code));
  return codes;
}

// Only use inside the account transaction. Consumption and the new session
// commit together, including for two devices using the same one-time proof.
export async function consumeProof(store, row, factor, data, now) {
  if (!factor) return;
  const token = data.proof ?? '';
  if (/^\d{6}$/.test(token)) {
    acceptToken(factor, data.handle, token, now);
    await store.audit('factor-totp', row.id, now);
    return;
  }
  const index = factor.backups.indexOf(backupDigest(store, row.id, token));
  requireThat(index !== -1, rejected, 403);
  factor.backups.splice(index, 1);
  await store.audit('factor-backup', row.id, now);
}
