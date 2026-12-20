import { randomBytes, createHmac, hkdfSync } from 'node:crypto';
import { mkdirSync, existsSync, writeFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createStoreProtection, parseProtectionKey, readBoundedFile } from '../classroom-protection.js';

export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function requireThat(condition, message, status = 400) {
  if (!condition) throw new AppError(status, message);
}

const schema = [
  'CREATE TABLE IF NOT EXISTS settings (id TEXT PRIMARY KEY, value TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, role TEXT NOT NULL, hash TEXT NOT NULL, recovery TEXT UNIQUE, profile TEXT NOT NULL, created INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE, seen INTEGER NOT NULL, expires INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS user_sessions ON sessions(user)',
  'CREATE TABLE IF NOT EXISTS codes (digest TEXT PRIMARY KEY, created INTEGER NOT NULL, expires INTEGER NOT NULL, used INTEGER)',
  'CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE, invite TEXT UNIQUE, detail TEXT NOT NULL, created INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS owner_rooms ON rooms(owner)',
  'CREATE TABLE IF NOT EXISTS members (room TEXT NOT NULL REFERENCES rooms ON DELETE CASCADE, user TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE, joined INTEGER NOT NULL, PRIMARY KEY(room,user))',
  'CREATE INDEX IF NOT EXISTS user_memberships ON members(user)',
  'CREATE TABLE IF NOT EXISTS assignments (room TEXT NOT NULL REFERENCES rooms ON DELETE CASCADE, lesson TEXT NOT NULL, opened INTEGER NOT NULL, due INTEGER, closed INTEGER, PRIMARY KEY(room,lesson))',
  'CREATE TABLE IF NOT EXISTS studio (room TEXT NOT NULL REFERENCES rooms ON DELETE CASCADE, lesson TEXT NOT NULL, content TEXT NOT NULL, PRIMARY KEY(room,lesson))',
  'CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE, room TEXT REFERENCES rooms ON DELETE CASCADE, lesson TEXT NOT NULL, round INTEGER NOT NULL, revision INTEGER NOT NULL, updated INTEGER NOT NULL, summary TEXT NOT NULL, detail TEXT NOT NULL, FOREIGN KEY(room,user) REFERENCES members(room,user) ON DELETE CASCADE)',
  "CREATE UNIQUE INDEX IF NOT EXISTS enrollment ON runs(user,COALESCE(room,''),lesson,round)",
  'CREATE INDEX IF NOT EXISTS course_runs ON runs(room,lesson,round)',
  'CREATE TABLE IF NOT EXISTS lesson_watches (id TEXT PRIMARY KEY, room TEXT NOT NULL REFERENCES rooms ON DELETE CASCADE, lesson TEXT NOT NULL, threshold INTEGER NOT NULL, online INTEGER NOT NULL, expires INTEGER NOT NULL, UNIQUE(room,lesson))',
  'CREATE TABLE IF NOT EXISTS watch_evidence (watch TEXT NOT NULL REFERENCES lesson_watches ON DELETE CASCADE, topic TEXT NOT NULL, member TEXT NOT NULL, PRIMARY KEY(watch,topic,member))',
  'CREATE TABLE IF NOT EXISTS plan_outbox (watch TEXT PRIMARY KEY REFERENCES lesson_watches ON DELETE CASCADE, created INTEGER NOT NULL, payload TEXT NOT NULL, available INTEGER NOT NULL, attempts INTEGER NOT NULL, lease TEXT)',
  'CREATE INDEX IF NOT EXISTS ready_jobs ON plan_outbox(available)',
  'CREATE TABLE IF NOT EXISTS lesson_plans (id TEXT PRIMARY KEY, room TEXT NOT NULL REFERENCES rooms ON DELETE CASCADE, lesson TEXT NOT NULL, created INTEGER NOT NULL, payload TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS class_plans ON lesson_plans(room,lesson,created DESC)',
  'CREATE TABLE IF NOT EXISTS agent_traces (id TEXT PRIMARY KEY, run TEXT NOT NULL REFERENCES runs ON DELETE CASCADE, room TEXT NOT NULL REFERENCES rooms ON DELETE CASCADE, lesson TEXT NOT NULL, created INTEGER NOT NULL, payload TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS class_traces ON agent_traces(room,lesson,created DESC)',
  'CREATE INDEX IF NOT EXISTS traces_by_run ON agent_traces(run)',
  'CREATE TABLE IF NOT EXISTS bookmarks (user TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE, resource TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(user,resource))',
  'CREATE TABLE IF NOT EXISTS return_checks (run TEXT PRIMARY KEY REFERENCES runs ON DELETE CASCADE, record TEXT NOT NULL, updated INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS annotations (run TEXT PRIMARY KEY REFERENCES runs ON DELETE CASCADE, content TEXT NOT NULL, updated INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS limits (id TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS audit (seq INTEGER PRIMARY KEY, time INTEGER, subject TEXT, action TEXT, stamp TEXT NOT NULL)'
];

export function openPlatform(directory, masterFile) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = join(directory, 'campus.sqlite');
  const keyPath = masterFile ?? join(directory, 'storage.key');
  if (!masterFile && !existsSync(keyPath) && !existsSync(file)) {
    writeFileSync(keyPath, randomBytes(32).toString('base64'), { flag: 'wx', mode: 0o600 });
  }
  const key = parseProtectionKey(readBoundedFile(keyPath, 128).trim(), 'PROMAIC_MASTER');
  const store = createStore(file, key);
  chmodSync(file, 0o600);
  return store;
}

function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    if (result instanceof Promise) throw new Error('请在事务外等待模型和网络。');
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function recorder(store) {
  const stamp = (previous, time, subject, action) =>
    store.digest('audit', JSON.stringify([previous, time, subject, action]));
  function audit(action, id, time = Date.now()) {
    const subject = store.digest('subject', id);
    const previous = store.get('SELECT stamp FROM audit ORDER BY seq DESC LIMIT 1')?.stamp ?? '';
    store.run('INSERT INTO audit(time,subject,action,stamp) VALUES (?,?,?,?)',
      time, subject, action, stamp(previous, time, subject, action));
  }
  function verify() {
    let previous = '';
    for (const row of store.all('SELECT * FROM audit ORDER BY seq')) {
      if (stamp(previous, row.time, row.subject, row.action) !== row.stamp) return false;
      previous = row.stamp;
    }
    return true;
  }
  return { audit, verify };
}

export function createStore(file = ':memory:', master = randomBytes(32)) {
  const derive = label => Buffer.from(hkdfSync('sha256', master, 'ProMAIC-v1', label, 32));
  const secret = derive('encrypt');
  const index = derive('lookup');
  const box = domain => createStoreProtection({ key: secret, domain });
  const db = new DatabaseSync(file);
  const store = {
    db,
    close: () => db.close(),
    tx: fn => transaction(db, fn),
    get: (sql, ...params) => db.prepare(sql).get(...params),
    all: (sql, ...params) => db.prepare(sql).all(...params),
    run: (sql, ...params) => db.prepare(sql).run(...params),
    seal: (domain, record) => box(domain).seal(record),
    open: (domain, data) => box(domain).open(data),
    digest: (type, value) => createHmac('sha256', index).update(type + '\0' + value).digest('hex')
  };
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;');
    store.tx(() => {
      for (const sql of schema) db.exec(sql);
      const expected = store.digest('check', 'v1');
      store.run("INSERT OR IGNORE INTO settings(id,value) VALUES ('check',?)", expected);
      if (store.get("SELECT value FROM settings WHERE id='check'").value !== expected) throw new Error('数据库与密钥不匹配。');
    });
    return Object.assign(store, recorder(store));
  } catch (error) {
    db.close();
    throw error;
  }
}

// Counters live in SQLite so restarting the server cannot replenish the daily model allowance.
export function consume(store, scope, count, interval, now) {
  requireThat(count > 0, '当前服务额度暂不可用。', 429);
  const key = store.digest('quota', scope);
  const row = store.get('SELECT count,expires FROM limits WHERE id=?', key);
  if (row && now < row.expires) {
    requireThat(row.count < count, '本时段操作次数已达上限，请稍后再试。', 429);
    store.run('UPDATE limits SET count=count+1 WHERE id=?', key);
  } else {
    store.run('INSERT OR REPLACE INTO limits VALUES (?,1,?)', key, now + interval);
  }
}
