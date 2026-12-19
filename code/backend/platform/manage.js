import { backup, DatabaseSync } from 'node:sqlite';
import { chmodSync, existsSync } from 'node:fs';
import { configuration } from './server.js';
import { openPlatform, requireThat } from './store.js';
import { issueCodes } from './accounts.js';

const [action, value] = process.argv.slice(2);
const { directory, keyFile } = configuration(process.env);
process.umask(0o077);
const store = openPlatform(directory, keyFile);
try {
  switch (action) {
    case 'codes':
      for (const code of issueCodes(store, Number(value ?? '1'))) console.log(code);
      break;
    case 'verify':
      requireThat(store.verify(), '审计签名不一致。');
      requireThat(store.get('PRAGMA quick_check').quick_check === 'ok', '数据库完整性检查失败。');
      console.log('数据库及审计签名通过校验。');
      break;
    case 'backup': {
      requireThat(value && !existsSync(value), '需要未被使用的备份文件名。');
      await backup(store.db, value);
      chmodSync(value, 0o600);
      const copy = new DatabaseSync(value, { readOnly: true });
      try {
        requireThat(copy.prepare('PRAGMA integrity_check').get().integrity_check === 'ok', '备份校验失败。');
      } finally {
        copy.close();
      }
      console.log('备份完成，数据库完整性检查通过。');
      break;
    }
    default:
      throw new Error('使用 codes [数量]、backup <新文件> 或 verify。');
  }
} finally {
  store.close();
}
