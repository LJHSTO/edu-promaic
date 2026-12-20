function failure(reply, status) {
  if (status === 401) window.dispatchEvent(new Event('session-ended'));
  const error = new Error(reply?.error ?? '未能完成备课。请刷新后查看是否已有新建议。');
  error.status = status;
  return error;
}

function decode(frame, onStep) {
  const lines = frame.split(/\r?\n/);
  const event = lines.find(line => line.startsWith('event:'))?.slice(6).trim();
  const text = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
  if (!event || !text) return;
  const data = JSON.parse(text);
  if (event === 'failed') throw failure(data, data.status);
  if (event === 'step') onStep(data);
  if (event === 'result') return data;
}

// Decode across arbitrary byte boundaries, including split UTF-8 characters.
export async function consumePlan(stream, onStep) {
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  try {
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      pending += chunk.value;
      const frames = pending.split(/\r?\n\r?\n/);
      pending = frames.pop();
      for (const frame of frames) {
        const result = decode(frame, onStep);
        if (result) return result;
      }
    }
    throw failure(null, 502);
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function requestPlan(data, signal, onStep) {
  const res = await fetch('./api/teacher/plan/generate', {
    method: 'POST', credentials: 'same-origin', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(28_000)]),
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' }, body: JSON.stringify(data)
  });
  if (!res.ok) throw failure(await res.json().catch(() => null), res.status);
  if (!res.headers.get('content-type')?.includes('text/event-stream')) return res.json();
  return consumePlan(res.body, onStep);
}
