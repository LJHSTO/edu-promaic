import { randomBytes } from 'node:crypto';
import { connectionConfig, openPostgres, poolFor } from '../../code/backend/platform/postgres.js';

// Always use a fresh schema. The web service schema is never a test target.
export async function isolatedPostgres(master = randomBytes(32)) {
  const options = connectionConfig(process.env.PROMAIC_PG_TEST_FILE);
  const namespace = 'promaic_test_' + randomBytes(10).toString('hex');
  const owner = poolFor(options, namespace);
  const open = (key = master) => openPostgres(options, key, { namespace });
  const dispose = async () => {
    try {
      await owner.query('DROP SCHEMA IF EXISTS ' + namespace + ' CASCADE');
    } finally {
      await owner.end();
    }
  };
  try {
    const store = await openPostgres(options, master, { namespace, init: true });
    return { store, open, dispose };
  } catch (error) {
    await dispose();
    throw error;
  }
}
