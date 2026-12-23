import { randomUUID } from 'node:crypto';

export function outputFor(request, name, question = '只移动实心点，两侧靠近的高度会改变吗？') {
  if (name === 'search_openmaic') return { focus: 'point' };
  if (name === 'preview_conditions') return { view: 'changed' };
  const tool = request.tools.find(item => item.function.name === name);
  const source = tool?.function.parameters.properties.source?.enum?.[0];
  if (name === 'propose_lesson') {
    const seen = request.messages.some(message => message.role === 'tool' && message.content.includes('table'));
    return { source, compare: seen, question, opener: 'simulation' };
  }
  return { source, cue: 'contrast', ...(name === 'sample_neighborhood' ? { step: 0.01 } : {}) };
}

export function reply(request, name = request.tools[0].function.name, question) {
  return { id: randomUUID(), name, args: outputFor(request, name, question), model: 'fixture' };
}

export function fixture(fn = request => reply(request)) {
  const seen = [];
  const infer = async (request, signal, record) => {
    signal?.throwIfAborted();
    seen.push(request);
    record?.({ model: 'fixture', usage: { input: 99, output: 20 } });
    return fn(request, signal);
  };
  return Object.assign(infer, { functions: true, seen });
}
