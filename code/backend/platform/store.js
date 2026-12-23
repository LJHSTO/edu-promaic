import { randomBytes, createHmac, hkdfSync } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync, existsSync, writeFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createStoreProtection, parseProtectionKey, readBoundedFile } from '../classroom-protection.js';
import { schema, priorReceipts } from './schema.js';

export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function requireThat(condition, message, status = 400) {
  if (!condition) throw new AppError(status, message);
}

export function storageKey(file) {
  requireThat(file, '缺少存储密钥。');
  return parseProtectionKey(readBoundedFile(file, 128).trim(), 'PROMAIC_MASTER');
}

export function openPlatform(directory, masterFile) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = join(directory, 'campus.sqlite');
  const keyPath = masterFile ?? join(directory, 'storage.key');
  if (!masterFile && !existsSync(keyPath) && !existsSync(file)) {
    writeFileSync(keyPath, randomBytes(32).toString('base64'), { flag: 'wx', mode: 0o600 });
  }
  const store = createStore(file, storageKey(keyPath));
  chmodSync(file, 0o600);
  return store;
}

function protection(master) {
  const derive = label => Buffer.from(hkdfSync('sha256', master, 'ProMAIC-v1', label, 32));
  const secret = derive('encrypt');
  const index = derive('lookup');
  const box = domain => createStoreProtection({ key: secret, domain });
  return {
    seal: (domain, record) => box(domain).seal(record),
    open: (domain, data) => box(domain).open(data),
    digest: (type, value) => createHmac('sha256', index).update(type + '\0' + value).digest('hex')
  };
}

function journal(store, scope) {
  const stamp = (previous, time, subject, action) =>
    store.digest('audit', JSON.stringify([previous, time, subject, action]));
  async function audit(action, id, time = Date.now()) {
    const entry = { action, subject: store.digest('subject', id), time };
    const stage = () => { scope.getStore().events.push(entry); };
    if (scope.getStore()) stage();
    else await store.tx(stage);
  }
  // Serialize only the last step of a write. Nothing is appended if the business transaction aborts.
  async function flush({ events, client }) {
    if (!events.length) return;
    await client.lock('audit');
    const head = await store.get('SELECT seq,stamp FROM audit ORDER BY seq DESC LIMIT 1');
    let seq = head?.seq ?? 0;
    let last = head?.stamp ?? '';
    const values = [];
    for (const { time, subject, action } of events) {
      last = stamp(last, time, subject, action);
      values.push(++seq, time, subject, action, last);
    }
    const parameters = events.map(() => '(?,?,?,?,?)').join(',');
    await store.run('INSERT INTO audit(seq,time,subject,action,stamp) VALUES ' + parameters, ...values);
  }
  async function verify() {
    let previous = '';
    let seq = 0;
    for (const row of await store.all('SELECT * FROM audit ORDER BY seq')) {
      if (row.seq !== ++seq || stamp(previous, row.time, row.subject, row.action) !== row.stamp) return false;
      previous = row.stamp;
    }
    return true;
  }
  return { audit, flush, verify };
}

// Each asynchronous transaction uses exactly one connection. A model call must run outside it.
export function bindStore(adapter, master) {
  const scope = new AsyncLocalStorage();
  const query = method => (sql, ...args) => {
    const context = scope.getStore();
    if (!context) return adapter.query(method, sql, args);
    requireThat(context.active, '事务已结束。');
    return context.client.query(method, sql, args);
  };
  const store = { ...protection(master), kind: adapter.kind, close: adapter.close,
    get: query('get'), all: query('all'), run: query('run') };
  const { audit, verify, flush } = journal(store, scope);
  function transaction(work, locks = [], snapshot = false) {
    requireThat(!scope.getStore(), '不能重复开启事务。');
    return adapter.transaction(async client => {
      const state = { client, events: [], active: true };
      return scope.run(state, async () => {
        try {
          for (const key of [...new Set(locks)].sort()) await client.lock(key);
          const result = await work();
          await flush(state);
          return result;
        } finally {
          state.active = false;
        }
      });
    }, snapshot);
  }
  const lock = (name, shared = false) => scope.getStore().client.lock(name, shared);
  return Object.assign(store, { tx: transaction, audit, verify, lock, snapshot: work => transaction(work, [], true) });
}

// SQLite has one synchronous driver connection. Queue entire transactions as a unit even across await.
function sqlite(db) {
  const query = (method, sql, args) => db.prepare(sql)[method](...args);
  let tail = Promise.resolve();
  function enqueue(work) {
    const result = tail.then(work);
    tail = result.catch(() => {});
    return result;
  }
  function transaction(work, snapshot) {
    return enqueue(async () => {
      db.exec(snapshot ? 'BEGIN' : 'BEGIN IMMEDIATE');
      try {
        const result = await work({ query, lock: () => {} });
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    });
  }
  return { kind: 'sqlite', close: () => db.close(), transaction, query: (...args) => enqueue(() => query(...args)) };
}

export function createStore(file = ':memory:', master = randomBytes(32)) {
  const db = new DatabaseSync(file);
  const store = bindStore(sqlite(db), master);
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE;');
    const installed = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='study_receipts'").get();
    for (const sql of schema) db.exec(sql);
    const expected = store.digest('check', 'v1');
    db.prepare("INSERT OR IGNORE INTO settings(id,value) VALUES ('check',?)").run(expected);
    requireThat(db.prepare("SELECT value FROM settings WHERE id='check'").get().value === expected, '数据库与密钥不匹配。');
    if (!installed) {
      const write = db.prepare('INSERT INTO study_receipts VALUES(?,?,?,?)');
      for (const receipt of priorReceipts(store, db.prepare('SELECT id,detail FROM runs').all())) write.run(...Object.values(receipt));
    }
    db.exec('COMMIT');
    return Object.assign(store, { db });
  } catch (error) {
    db.close();
    throw error;
  }
}

// The counter update and limit check are one statement on either database.
export async function consume(store, scope, count, interval, now) {
  requireThat(count > 0, '当前服务额度暂不可用。', 429);
  const key = store.digest('quota', scope);
  const changed = await store.run(
    'INSERT INTO limits(id,count,expires) VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET ' +
    'count=CASE WHEN limits.expires<=? THEN 1 ELSE limits.count+1 END,' +
    'expires=CASE WHEN limits.expires<=? THEN excluded.expires ELSE limits.expires END ' +
    'WHERE limits.expires<=? OR limits.count<?', key, now + interval, now, now, now, count);
  requireThat(changed.changes, '本时段操作次数已达上限。', 429);
}

export function readSnapshot(file, key) {
  const db = new DatabaseSync(file, { readOnly: true });
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;');
  return Object.assign(bindStore(sqlite(db), key), { db });
}
