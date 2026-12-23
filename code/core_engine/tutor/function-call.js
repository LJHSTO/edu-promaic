import { z } from 'zod';

// The same schema is used to advertise an action and to check the response.
// Only the application supplies the implementation and its data scope.
export function definition(name, description, schema) {
  const parameters = z.toJSONSchema(schema, { target: 'draft-7' });
  delete parameters.$schema;
  return { schema, spec: { type: 'function', function: { name, description, parameters } } };
}

export const message = (role, data) => ({ role, content: typeof data === 'string' ? data : JSON.stringify(data) });

export async function chooseFunction(infer, messages, catalog, signal) {
  const tools = catalog.map(item => item.spec);
  const result = await infer({ mode: 'functions', tools, messages }, signal);
  const item = catalog.find(tool => tool.spec.function.name === result.name);
  if (!item || !result.id) throw new Error('scope');
  const input = item.schema.safeParse(result.args);
  if (!input.success) throw new Error('invalid');
  return { ...result, args: input.data };
}

export function observation({ id, name, args }, output) {
  return [
    { role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] },
    { ...message('tool', output), tool_call_id: id }
  ];
}
