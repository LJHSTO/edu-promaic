// Only project the fields needed by the profiler. Do not keep free-form
// text, dates, request IDs, classroom identifiers or episode identifiers.
function check(valid) {
  if (!valid) throw new TypeError('Invalid trace');
}

function duration(value) {
  check(Number.isFinite(value) && value >= 0 && value <= 3_600_000);
  return value;
}

function count(value) {
  check(Number.isSafeInteger(value) && value >= 0 && value <= 100_000_000);
  return value;
}

function token(value) {
  if (value == null) return undefined;
  check(typeof value === 'string' && /^[a-zA-Z0-9][\w./:-]{0,95}$/.test(value));
  return value;
}

function variant(value, types) {
  check(types.includes(value));
  return value;
}

function list(values, limit, convert) {
  check(Array.isArray(values) && values.length <= limit);
  return values.map(convert);
}

function span({ name, start, ms, status }, index) {
  check(typeof name === 'string' && typeof status === 'string');
  return { seq: index + 1, name: token(name), start: duration(start), ms: duration(ms), status: token(status) };
}

function call({ attempted, ms, result, model, protocol, usage }) {
  check(typeof attempted === 'boolean' && typeof result === 'string');
  const item = { attempted, ms: duration(ms), result: token(result), model: token(model), protocol: token(protocol) };
  if (usage) item.usage = { input: count(usage.input), output: count(usage.output) };
  return item;
}

const sources = ['teacher', 'observe', 'feedback', 'requested', 'accepted', 'protected'];
const routes = ['online', 'local', 'fallback', 'protected'];

function omissions(signals) {
  if (signals == null) return;
  const names = ['prediction', 'rationale', 'prior', 'confidence'];
  const reduced = list(signals, names.length, item => {
    check(typeof item.status === 'string');
    return { signal: variant(item.signal, names), status: token(item.status), reason: token(item.reason) };
  });
  check(new Set(reduced.map(item => item.signal)).size === reduced.length);
  return reduced;
}

function policy(timing) {
  if (!timing) return;
  const options = ['balanced', 'early', 'repeat'];
  const variants = list(timing.variants, 3, item => ({
    evidence: variant(item.evidence, options), status: token(item.status), reason: token(item.reason)
  }));
  check(new Set(variants.map(item => item.evidence)).size === 3);
  return { current: variant(timing.current, options), variants, signals: omissions(timing.signals) };
}

function investigation(value) {
  if (!value) return;
  const numeric = ['samples', 'compatible', 'firstMoves', 'length', 'previousLength', 'nextLength'];
  const fields = numeric.filter(k => value[k] != null).map(k => [k, count(value[k])]);
  return { ...Object.fromEntries(fields), selected: token(value.selected),
    tries: value.tries ? list(value.tries, 4, token) : [] };
}

function project(row) {
  const spans = list(row.spans, 32, span);
  const ms = duration(row.ms);
  check(spans.every(item => item.start + item.ms <= ms + 0.05));
  return {
    ms, spans, experiment: investigation(row.experiment), calls: list(row.calls, 12, call), timing: policy(row.timing),
    origin: variant(row.origin, sources), route: variant(row.route, routes),
    status: token(row.status), action: token(row.action), source: token(row.source), fn: token(row.fn),
    cue: row.cue == null ? undefined : variant(row.cue, ['locate', 'contrast', 'predict']),
    fallback: token(row.fallback), trigger: row.trigger ? count(row.trigger.count) : null
  };
}

export function readRecords(text) {
  const data = JSON.parse(text);
  const rows = list(data.rows ?? data.observations, 100, project);
  check(rows.length);
  return rows;
}

export function statistics(rows) {
  const all = rows.flatMap(row => row.calls);
  const calls = all.filter(item => item.attempted);
  const known = calls.filter(item => item.usage);
  const input = known.reduce((n, item) => n + item.usage.input, 0);
  const output = known.reduce((n, item) => n + item.usage.output, 0);
  const sorted = rows.map(row => row.ms).sort((a, b) => a - b);
  return {
    calls: calls.length, metered: known.length, tokens: input + output, p95: sorted[Math.ceil(rows.length * 0.95) - 1],
    fallbacks: rows.filter(row => row.route === 'fallback').length
  };
}
