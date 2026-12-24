import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { handle } from './accounts.js';
import { credentials, saveCredentials } from './identity.js';
import { requireThat } from './store.js';

const privilege = {
  system: ['init-pg', 'migrate-pg', 'backup', 'codes', 'suspend', 'resume'],
  security: ['allow-export', 'block-export'],
  audit: ['verify', 'audit-summary']
};
const login = z.string().regex(/^[a-z_][a-z0-9_-]{0,31}$/);
const mapping = z.strictObject({ system: login, security: login, audit: login });

// The root-owned launcher gets the caller from sudo. No HTTP route, role
// argument or account preference is accepted as a management identity.
export function permit(operation, operator, source) {
  const parsed = mapping.safeParse(source);
  requireThat(parsed.success && new Set(Object.values(parsed.data)).size === 3, '三类管理职责必须由独立的系统身份承担。');
  const role = Object.keys(privilege).find(name => parsed.data[name] === operator);
  requireThat(role && privilege[role].includes(operation), '当前管理身份无权执行该命令。', 403);
  return role;
}

export function operatorFor(operation, env) {
  const path = env.PROMAIC_OPERATORS_FILE;
  const actor = env.PROMAIC_OPERATOR;
  if (!path) {
    requireThat(env.PROMAIC_AUTH_POLICY !== 'campus', '校园策略需要先配置管理身份。', 403);
    return { role: 'local', actor: actor ?? 'local-console' };
  }
  const role = permit(operation, actor, JSON.parse(readFileSync(path, 'utf8')));
  return { role, actor };
}

export async function changeAccess(store, operation, who, operator, now = Date.now()) {
  const name = handle.safeParse(who);
  requireThat(name.success, '请填写有效的自选账号。');
  const target = store.digest('handle', name.data);
  const account = await store.get('SELECT id FROM accounts WHERE handle=?', target);
  requireThat(account, '找不到这个账号。', 404);
  await store.tx(async () => {
    const row = await store.get('SELECT * FROM accounts WHERE id=?', account.id);
    requireThat(row, '账号状态已改变。', 409);
    const record = credentials(store, row);
    if (['suspend', 'resume'].includes(operation)) {
      record.disabled = operation === 'suspend';
      if (!record.disabled) record.reactivated = now;
      if (record.disabled) await store.run('DELETE FROM lesson_watches WHERE room IN (SELECT id FROM rooms WHERE owner=?)', row.id);
    } else {
      requireThat(row.role === 'teacher' && ['allow-export', 'block-export'].includes(operation), '仅支持单独调整教师的导出权限。');
      record.noExport = operation === 'block-export';
    }
    await saveCredentials(store, row, record);
    await store.run('DELETE FROM sessions WHERE "user"=?', row.id);
    await store.audit('operator:' + operator.role + ':' + operation + ':ok:' + store.digest('subject', row.id).slice(0, 24), operator.actor, now);
  }, ['account/' + account.id]);
}

export async function auditSummary(store) {
  return store.snapshot(async () => {
    requireThat(await store.verify(), '审计顺序或签名不一致，停止生成报告。', 503);
    const range = await store.get('SELECT count(*) entries,min(time) first_event,max(time) last_event FROM audit');
    const groups = await store.all('SELECT action,count(*) n FROM audit GROUP BY action');
    const totals = new Map();
    for (const { action, n } of groups) {
      const name = action.replace(/:[a-f0-9]{24}$/, '');
      totals.set(name, (totals.get(name) ?? 0) + n);
    }
    return { verified: true, ...range, counts: Object.fromEntries([...totals].sort(([a], [b]) => a.localeCompare(b))) };
  });
}
