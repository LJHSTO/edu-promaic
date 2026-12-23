import { join } from 'node:path';
import { configuration } from './server.js';
import { requireThat, storageKey } from './store.js';
import { openConfigured } from './postgres.js';
import { migrateFile, portableBackup, verifyStore } from './transfer.js';
import { issueCodes } from './accounts.js';

const [action, value] = process.argv.slice(2);
const config = configuration(process.env);
const key = () => storageKey(config.keyFile ?? join(config.directory, 'storage.key'));
process.umask(0o077);
const init = ['init-pg', 'migrate-pg'].includes(action);
requireThat(!init || config.pgFile, '请指定 PROMAIC_PG_FILE。');
const store = await openConfigured(config, init);
try {
  switch (action) {
    case 'codes':
      for (const code of await issueCodes(store, Number(value ?? '1'))) console.log(code);
      break;
    case 'init-pg':
    case 'verify':
      await store.snapshot(() => verifyStore(store));
      console.log('数据库及审计签名通过校验。', store.kind);
      break;
    case 'migrate-pg': {
      const result = await migrateFile(store, value, key());
      console.log('迁移完成，已核对 ' + result.tables + ' 张表的字段、行数据和审计顺序。');
      break;
    }
    case 'backup':
      await portableBackup(store, value, key());
      console.log('备份完成，数据库完整性检查通过。');
      break;
    default:
      throw new Error('使用 codes [数量]、backup <新文件>、verify、init-pg 或 migrate-pg <SQLite 快照>。');
  }
} finally {
  await store.close();
}
