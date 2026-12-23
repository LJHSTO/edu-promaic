export const schema = [
  'CREATE TABLE IF NOT EXISTS settings (id TEXT PRIMARY KEY, value TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, role TEXT NOT NULL, hash TEXT NOT NULL, recovery TEXT UNIQUE, profile TEXT NOT NULL, created INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, "user" TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE, seen INTEGER NOT NULL, expires INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS user_sessions ON sessions("user")',
  'CREATE TABLE IF NOT EXISTS codes (digest TEXT PRIMARY KEY, created INTEGER NOT NULL, expires INTEGER NOT NULL, used INTEGER)',
  'CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE, invite TEXT UNIQUE, detail TEXT NOT NULL, created INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS owner_rooms ON rooms(owner)',
  'CREATE TABLE IF NOT EXISTS members (room TEXT NOT NULL REFERENCES rooms ON DELETE CASCADE, "user" TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE, joined INTEGER NOT NULL, PRIMARY KEY(room,"user"))',
  'CREATE INDEX IF NOT EXISTS user_memberships ON members("user")',
  'CREATE TABLE IF NOT EXISTS assignments (room TEXT NOT NULL REFERENCES rooms ON DELETE CASCADE, lesson TEXT NOT NULL, opened INTEGER NOT NULL, due INTEGER, closed INTEGER, PRIMARY KEY(room,lesson))',
  'CREATE TABLE IF NOT EXISTS studio (room TEXT NOT NULL REFERENCES rooms ON DELETE CASCADE, lesson TEXT NOT NULL, content TEXT NOT NULL, PRIMARY KEY(room,lesson))',
  'CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, "user" TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE, room TEXT REFERENCES rooms ON DELETE CASCADE, lesson TEXT NOT NULL, round INTEGER NOT NULL, revision INTEGER NOT NULL, updated INTEGER NOT NULL, summary TEXT NOT NULL, detail TEXT NOT NULL, FOREIGN KEY(room,"user") REFERENCES members(room,"user") ON DELETE CASCADE)',
  `CREATE UNIQUE INDEX IF NOT EXISTS enrollment ON runs("user",COALESCE(room,''),lesson,round)`,
  'CREATE INDEX IF NOT EXISTS course_runs ON runs(room,lesson,round)',
  'CREATE TABLE IF NOT EXISTS study_receipts (run TEXT NOT NULL REFERENCES runs ON DELETE CASCADE, event_key TEXT NOT NULL, fingerprint TEXT NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY(run,event_key), UNIQUE(run,revision))',
  'CREATE TABLE IF NOT EXISTS lesson_watches (id TEXT PRIMARY KEY, room TEXT NOT NULL REFERENCES rooms ON DELETE CASCADE, lesson TEXT NOT NULL, threshold INTEGER NOT NULL, online INTEGER NOT NULL, expires INTEGER NOT NULL, UNIQUE(room,lesson))',
  'CREATE TABLE IF NOT EXISTS watch_evidence (watch TEXT NOT NULL REFERENCES lesson_watches ON DELETE CASCADE, topic TEXT NOT NULL, member TEXT NOT NULL, PRIMARY KEY(watch,topic,member))',
  'CREATE TABLE IF NOT EXISTS plan_outbox (watch TEXT PRIMARY KEY REFERENCES lesson_watches ON DELETE CASCADE, created INTEGER NOT NULL, payload TEXT NOT NULL, available INTEGER NOT NULL, attempts INTEGER NOT NULL, lease TEXT)',
  'CREATE INDEX IF NOT EXISTS ready_jobs ON plan_outbox(available)',
  'CREATE TABLE IF NOT EXISTS lesson_plans (id TEXT PRIMARY KEY, room TEXT NOT NULL REFERENCES rooms ON DELETE CASCADE, lesson TEXT NOT NULL, created INTEGER NOT NULL, payload TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS class_plans ON lesson_plans(room,lesson,created DESC)',
  'CREATE TABLE IF NOT EXISTS agent_traces (id TEXT PRIMARY KEY, run TEXT NOT NULL REFERENCES runs ON DELETE CASCADE, room TEXT NOT NULL REFERENCES rooms ON DELETE CASCADE, lesson TEXT NOT NULL, created INTEGER NOT NULL, payload TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS class_traces ON agent_traces(room,lesson,created DESC)',
  'CREATE INDEX IF NOT EXISTS traces_by_run ON agent_traces(run)',
  'CREATE TABLE IF NOT EXISTS bookmarks ("user" TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE, resource TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY("user",resource))',
  'CREATE TABLE IF NOT EXISTS return_checks (run TEXT PRIMARY KEY REFERENCES runs ON DELETE CASCADE, record TEXT NOT NULL, updated INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS annotations (run TEXT PRIMARY KEY REFERENCES runs ON DELETE CASCADE, content TEXT NOT NULL, updated INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS limits (id TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS audit (seq INTEGER PRIMARY KEY, time INTEGER, subject TEXT, action TEXT, stamp TEXT NOT NULL)'
];
export const orderedTables = new Set(['agent_traces', 'lesson_plans']);

// Closed list for snapshot transfer. No table or column identifiers come from the imported database.
export const tables = schema.filter(sql => sql.startsWith('CREATE TABLE')).map(sql => {
  const [, name, fields] = sql.match(/EXISTS (\w+) \((.+)\)$/);
  const columns = fields.split(', ').filter(field => !/^(PRIMARY|UNIQUE|FOREIGN)\b/.test(field)).map(field => field.split(' ')[0]);
  return { name, columns, ordered: orderedTables.has(name) };
});

export function postgresDefinition(sql) {
  const ddl = sql.replace(/\bINTEGER\b/g, 'BIGINT');
  const name = ddl.match(/^CREATE TABLE IF NOT EXISTS (\w+) /)?.[1];
  return orderedTables.has(name) ? ddl.slice(0, -1) + ', rowid BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE)' : ddl;
}

export function eventKey(store, run, id) {
  return store.digest('submission/' + run, id);
}

export function priorReceipts(store, rows) {
  return rows.flatMap(({ id, detail }) => {
    const { events } = store.open('run:' + id, detail);
    return events.flatMap(({ eventId, fingerprint }, i) => eventId && fingerprint
      ? [{ run: id, event_key: eventKey(store, id, eventId), fingerprint, revision: i + 1 }] : []);
  });
}
