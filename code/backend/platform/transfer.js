import { backup } from 'node:sqlite';
import { closeSync, chmodSync, openSync, rmSync } from 'node:fs';
import { createStore, readSnapshot, requireThat } from './store.js';
import { tables, priorReceipts } from './schema.js';
import { credentials } from './identity.js';
import { assertIdentity } from './postgres.js';

export async function verifyStore(store) {
  await assertIdentity(store);
  requireThat(await store.verify(), '审计签名或顺序不一致。');
  if (store.db) {
    requireThat((await store.get('PRAGMA integrity_check')).integrity_check === 'ok', '数据库完整性检查失败。');
    requireThat(!await store.get('PRAGMA foreign_key_check'), '外键检查失败。');
  } else {
    // Ensure every required table and column is readable with the current role.
    for (const { columns, name } of tables) await store.get('SELECT ' + columns.join(',') + ' FROM ' + name + ' LIMIT 0');
  }
}

async function readRows(store, { columns, name, ordered }) {
  if (name === 'study_receipts' && store.db && !await store.get("SELECT 1 FROM sqlite_master WHERE type='table' AND name='study_receipts'")) {
    return priorReceipts(store, await store.all('SELECT id,detail FROM runs'));
  }
  const exclude = name === 'settings' ? " WHERE id NOT IN ('check','schema')" : '';
  const ordering = ordered ? ' ORDER BY rowid' : '';
  return store.all('SELECT ' + columns.join(',') + ' FROM ' + name + exclude + ordering);
}

function compare(rows, table) {
  const normalized = rows.map(row => JSON.stringify(Object.values(row)));
  return JSON.stringify(table.ordered ? normalized : normalized.sort());
}

async function copyTable(source, target, table) {
  const rows = await readRows(source, table);
  const { columns, name } = table;
  const statement = 'INSERT INTO ' + name + '(' + columns.join(',') + ') VALUES ';
  const placeholder = '(' + columns.map(() => '?').join(',') + ')';
  for (let i = 0; i < rows.length; i += 100) {
    const batch = rows.slice(i, i + 100);
    await target.run(statement + batch.map(() => placeholder).join(','), ...batch.flatMap(row => Object.values(row)));
  }
  const copied = await readRows(target, table);
  requireThat(compare(rows, table) === compare(copied, table), '逐行校验失败。');
  return rows.length;
}

// One consistent source snapshot and one target transaction. Retain ciphertext and existing digests.
export async function transfer(source, target) {
  requireThat(source !== target && source.digest('check', 'v1') === target.digest('check', 'v1'), '两端主密钥不一致。');
  return source.snapshot(async () => {
    await verifyStore(source);
    return target.tx(async () => {
      if (!target.db) await target.run('LOCK TABLE ' + tables.map(t => t.name).join(',') + ' IN ACCESS EXCLUSIVE MODE');
      await assertIdentity(target);
      for (const table of tables) {
        requireThat(!(await readRows(target, table)).length, '目标库已有课堂记录，请改用空库。');
      }
      let copied = 0;
      for (const table of tables) copied += await copyTable(source, target, table);
      await verifyStore(target);
      return { tables: tables.length, copied };
    }, ['migration']);
  });
}

export async function migrateFile(store, path, master) {
  requireThat(path && store.kind === 'postgres', '迁移需要 SQLite 快照路径和 PostgreSQL 目标。');
  const source = readSnapshot(path, master);
  try {
    return await transfer(source, store);
  } finally {
    source.close();
  }
}

async function exportFile(store, path, master) {
  const file = createStore(path, master);
  try {
    await transfer(store, file);
  } finally {
    file.close();
  }
}

// Exercise the restore path without writing over a class or opening a port.
// Verify encrypted record bindings too. No row values leave the process.
export async function rehearseBackup(path, master) {
  const source = readSnapshot(path, master);
  const replica = createStore(':memory:', master);
  try {
    const { tables: restored } = await transfer(source, replica);
    for (const row of await replica.all('SELECT * FROM accounts')) {
      const verifier = credentials(replica, row).password;
      const profile = replica.open('account:' + row.id, row.profile);
      requireThat(/^[0-9a-f]{32}:[0-9a-f]{64}$/.test(verifier) &&
        replica.digest('handle', profile.handle) === row.handle, '账号恢复校验失败。');
    }
    for (const row of await replica.all('SELECT id,summary,detail FROM runs')) {
      replica.open('summary:' + row.id, row.summary);
      replica.open('run:' + row.id, row.detail);
    }
    return { restored, audit: await replica.verify(), bindings: true };
  } finally {
    source.close();
    replica.close();
  }
}

export async function portableBackup(store, path, master) {
  requireThat(path, '需要未被使用的备份文件名。');
  closeSync(openSync(path, 'wx', 0o600));
  try {
    if (store.db) await backup(store.db, path);
    else await exportFile(store, path, master);
    chmodSync(path, 0o600);
    const check = readSnapshot(path, master);
    try {
      await verifyStore(check);
    } finally {
      check.close();
    }
  } catch (error) {
    rmSync(path, { force: true });
    throw error;
  }
}
