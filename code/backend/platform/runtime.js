import { randomUUID } from 'node:crypto';
import { day } from './accounts.js';
import { consume } from './store.js';

const network = new Set(['provider', 'transport', 'busy']);
const validations = new Set(['scope', 'boundary', 'invalid', 'unfinished', 'limit', 'unsupported', 'repeated', 'off-topic']);

export function failureCode(error) {
  if (error.status === 429) return 'quota';
  if (error.name === 'TimeoutError') return 'timeout';
  if (error.name === 'AbortError') return 'cancelled';
  if (network.has(error.message)) return 'provider';
  if (['capacity', 'circuit'].includes(error.message)) return error.message;
  if (validations.has(error.message)) return error.message;
  return 'invalid';
}

// Each probe belongs to a generation. A late request from before the outage
// must not reset a more recent open circuit.
export function circuitBreaker(clock, threshold = 3, recovery = 30_000) {
  let failures = 0;
  let blockedUntil = 0;
  let probing = false;
  let generation = 0;
  function enter() {
    if (probing || clock() < blockedUntil) throw new Error('circuit');
    const version = generation;
    if (blockedUntil) probing = true;
    return result => {
      if (version !== generation) return;
      probing = false;
      if (['quota', 'capacity', 'cancelled'].includes(result)) return;
      if (!['provider', 'timeout'].includes(result)) {
        failures = blockedUntil = 0;
      } else if (++failures >= threshold) {
        blockedUntil = clock() + recovery;
        generation++;
      }
    };
  }
  return { enter };
}

async function reserve(store, user, room, daily, now) {
  await store.tx(async () => {
    await consume(store, 'model-per-minute/' + user.id, 6, 60_000, now);
    await consume(store, 'model/' + (room ? 'class/' : 'personal/') + user.id, room ? 36 : 6, day, now);
    await consume(store, 'all-inference', daily, day, now);
  });
}

const ms = start => Math.round(100 * (performance.now() - start)) / 100;

function modelCall(request) {
  return { mode: request.mode, protocol: request.mode === 'functions' ? 'tools' : 'json', attempted: false };
}

async function invokeModel(runtime, request, signal) {
  const { gate, reserveCall, trace, infer } = runtime;
  const entry = modelCall(request);
  const start = performance.now();
  let finish;
  try {
    signal?.throwIfAborted();
    finish = gate.enter();
    if (infer.available && !infer.available()) throw new Error('capacity');
    await reserveCall();
    entry.attempted = true;
    const result = await infer(request, signal, info => Object.assign(entry, info));
    entry.model = result.model;
    entry.result = 'ok';
    return result;
  } catch (error) {
    entry.result = signal?.aborted ? failureCode(signal.reason) : failureCode(error);
    if (entry.result === 'capacity') entry.attempted = false;
    throw error;
  } finally {
    finish?.(entry.result);
    trace?.recordCall({ ...entry, ms: ms(start) });
  }
}

export function provider(store, infer, clock, daily) {
  const gate = circuitBreaker(clock);
  return function inferenceFor(user, room, trace) {
    if (!infer || !user.allowInference) return null;
    const reserveCall = () => reserve(store, user, room, daily, clock());
    const runtime = { gate, reserveCall, trace, infer };
    return Object.assign((request, signal) => invokeModel(runtime, request, signal), { functions: Boolean(infer.functions) });
  };
}

// A trace has no arbitrary text attributes. Prompts, model text and user
// identities never enter it. Streaming only emits node state changes.
export function createTrace({ requestId = randomUUID(), progress, now }) {
  const start = performance.now();
  const spans = [];
  const calls = [];
  let seq = 0;
  let routing;
  async function step(name, fn) {
    const at = performance.now();
    const span = { name, seq: ++seq, start: ms(start) };
    progress?.({ ...span, status: 'running' });
    try {
      const result = await fn();
      span.status = 'ok';
      return result;
    } catch (error) {
      span.status = failureCode(error);
      throw error;
    } finally {
      span.ms = ms(at);
      spans.push(span);
      progress?.({ ...span });
    }
  }
  function snapshot() {
    return { requestId, at: now, ms: ms(start), spans, calls, ...routing };
  }
  return { step, decision: data => { routing = data; }, recordCall: entry => calls.push(entry), snapshot };
}
