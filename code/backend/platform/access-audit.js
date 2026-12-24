// Use only server-selected event names and opaque identifiers. Never pass
// request bodies, URLs, student answers or exception text to the journal.
const sensitive = new Set([
  '/rooms/create', '/rooms/join', '/rooms/invite', '/rooms/assign',
  '/study/notes', '/study/personal/delete', '/teacher/operations', '/teacher/overview',
  '/teacher/review', '/teacher/comment', '/teacher/export', '/teacher/design', '/teacher/return/publish',
  '/teacher/planning', '/teacher/plan/review', '/teacher/watch', '/teacher/editor'
]);
const identity = new Set(['/login', '/recover', '/password', '/register', '/factor', '/settings', '/logout']);

function target(store, data) {
  const key = data?.room ?? data?.run;
  return key ? ':' + store.digest('resource', key).slice(0, 24) : '';
}

function label(path) {
  return path.slice(1).replaceAll('/', '-');
}

export async function accessGranted(ctx, path, input) {
  if (sensitive.has(path)) await ctx.store.audit('access:' + label(path) + ':ok' + target(ctx.store, input), ctx.user.id, ctx.now);
}

export async function accessDenied(ctx, path, data, error, registered) {
  const { store, now, user } = ctx;
  const status = error.status;
  if (!registered || (!identity.has(path) && ![401, 403, 404, 429].includes(status))) return;
  const actor = user?.id ?? (typeof data?.handle === 'string' ? 'attempt/' + data.handle.trim().toLowerCase() : 'anonymous');
  await store.audit('access:' + label(path) + ':denied:' + (status ?? 500), actor, now);
}
