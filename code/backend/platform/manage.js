import { join } from 'node:path';
import { configuration } from './server.js';
import { requireThat, storageKey } from './store.js';
import { openConfigured } from './postgres.js';
import { migrateFile, portableBackup, rehearseBackup, verifyStore } from './transfer.js';
import { auditSummary, changeAccess, operatorFor } from './administration.js';
import { issueCodes } from './accounts.js';

const [action, value] = process.argv.slice(2);
const operator = operatorFor(action, process.env);
const config = configuration(process.env);
const key = () => storageKey(config.keyFile ?? join(config.directory, 'storage.key'));
process.umask(0o077);
const init = ['init-pg', 'migrate-pg'].includes(action);
requireThat(!init || config.pgFile, '请指定 PROMAIC_PG_FILE。');
const store = await openConfigured(config, init);
try {
  switch (action) {
    case 'suspend':
    case 'resume':
    case 'allow-export':
    case 'block-export':
      await changeAccess(store, action, value, operator);
      console.log('已更新账号权限并撤销现有会话。');
      break;
    case 'audit-summary':
      console.log(JSON.stringify(await auditSummary(store)));
      break;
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
    case 'backup': {
      await portableBackup(store, value, key());
      const verified = await rehearseBackup(value, key());
      console.log('备份已还原到隔离内存库，逐行、账号、学习记录和审计校验通过。', verified.restored, '张表');
      break;
    }
    default:
      throw new Error('请使用部署文档列出的管理命令。');
  }
} finally {
  await store.close();
}
