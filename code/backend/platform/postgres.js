import pg from 'pg';
import { z } from 'zod';
import { readBoundedFile } from '../classroom-protection.js';
import { bindStore, openPlatform, requireThat, storageKey } from './store.js';
import { schema, postgresDefinition } from './schema.js';

const parameters = z.strictObject({
  host: z.string().regex(/^(?:\/[A-Za-z0-9_./-]+|127\.0\.0\.1|::1)$/),
  port: z.number().int().min(1).max(65535).default(5432),
  user: z.string().regex(/^[a-z_][a-z0-9_-]{0,62}$/i),
  database: z.string().regex(/^[a-z_][a-z0-9_-]{0,62}$/i),
  password: z.string().min(1).max(512).optional()
});

export function connectionConfig(path) {
  try {
    return parameters.parse(JSON.parse(readBoundedFile(path, 4096)));
  } catch {
    throw new Error('请检查 PostgreSQL 本机连接配置。');
  }
}

function integer(value) {
  const number = Number(value);
  requireThat(Number.isSafeInteger(number), '数据库返回了超出范围的整数。');
  return number;
}

export function poolFor(options, namespace = 'promaic') {
  requireThat(/^(?:promaic|promaic_test_[a-f0-9]{20})$/.test(namespace), '数据库命名空间无效。');
  const pool = new pg.Pool({
    ...parameters.parse(options), max: 10, idleTimeoutMillis: 15_000, connectionTimeoutMillis: 5000,
    application_name: 'edu-promaic', options: '-c search_path=' + namespace + ',pg_catalog',
    statement_timeout: 15_000, lock_timeout: 5000, idle_in_transaction_session_timeout: 20_000,
    types: { getTypeParser: (oid, format) => oid === 20 && format !== 'binary' ? integer : pg.types.getTypeParser(oid, format) }
  });
  pool.on('error', () => console.error('postgres-idle-connection-closed'));
  return pool;
}

function access(connection) {
  return async (method, sql, values) => {
    // Only static SQL statements using positional value placeholders reach this adapter.
    let position = 0;
    const statement = sql.replace(/\?/g, () => '$' + (++position));
    requireThat(values.length === position, '数据库参数数量不正确。');
    const result = await connection.query(statement, values);
    if (method === 'all') return result.rows;
    if (method === 'get') return result.rows[0];
    return { changes: result.rowCount };
  };
}

async function transact(pool, fn, snapshot) {
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query(snapshot ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
    const lock = (scope, shared) => {
      const op = shared ? 'pg_advisory_xact_lock_shared' : 'pg_advisory_xact_lock';
      return client.query('SELECT ' + op + '(hashtextextended(current_schema() || $1, 0))', [scope]);
    };
    const result = await fn({ query: access(client), lock });
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { broken = true; }
    throw error;
  } finally {
    client.release(broken);
  }
}

async function initialize(store, namespace) {
  await store.tx(async () => {
    // Table creation only happens on an explicit admin command, never on web startup.
    await store.run('CREATE SCHEMA IF NOT EXISTS ' + namespace);
    for (const sql of schema) await store.run(postgresDefinition(sql));
    await store.run("INSERT INTO settings(id,value) VALUES ('check',?) ON CONFLICT(id) DO NOTHING", store.digest('check', 'v1'));
    await store.run("INSERT INTO settings(id,value) VALUES ('schema','1') ON CONFLICT(id) DO NOTHING");
    await assertIdentity(store);
  });
}

export async function assertIdentity(store) {
  const rows = await store.all("SELECT id,value FROM settings WHERE id IN ('check','schema')");
  const settings = Object.fromEntries(rows.map(row => [row.id, row.value]));
  requireThat(settings.check === store.digest('check', 'v1'), '数据库与密钥不匹配。');
  if (store.kind === 'postgres') requireThat(settings.schema === '1', '数据库结构版本不兼容。');
}

export async function openPostgres(options, key, { namespace = 'promaic', init = false } = {}) {
  const pool = poolFor(options, namespace);
  const store = bindStore({
    kind: 'postgres', query: access(pool), close: () => pool.end(),
    transaction: (fn, snapshot) => transact(pool, fn, snapshot)
  }, key);
  try {
    if (init) await initialize(store, namespace);
    else await assertIdentity(store);
    return store;
  } catch (error) {
    await pool.end();
    throw error;
  }
}

export function openConfigured({ pgFile, directory, keyFile }, init = false) {
  if (!pgFile) return openPlatform(directory, keyFile);
  return openPostgres(connectionConfig(pgFile), storageKey(keyFile), { init });
}
