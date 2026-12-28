import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const directory = new URL('../tests/investigation/', import.meta.url);
const read = name => JSON.parse(readFileSync(new URL(name + '.json', directory)));
const target = new URL('../code/frontend/platform/lab-traces.js', import.meta.url);

function publishedRun({ name, remote, logs }) {
  const entry = logs.find(row => row.action === 'labConsider');
  const readings = remote.rows.map(row => row.input);
  const calls = logs.flatMap(row => row.calls).filter(call => call.attempted).length;
  return { name, readings, calls, ms: entry?.ms, model: remote.plan?.provider,
    history: remote.plan?.history.map(step => [step.name, step.id, step.allowed]), result: remote.reveals?.map(row => [row.input, row.readings]) };
}

export function traceSource() {
  const { date, comparisons } = read('online');
  const cases = comparisons.map(publishedRun);
  return '// Generated from synthetic classroom traces via node scripts/lab-traces.js.\n' +
    'export default ' + JSON.stringify({ date, cases }, null, 2) + ';\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeFileSync(target, traceSource());
