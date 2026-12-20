import { api, box, button, check, date, form, h, label, p, selection, submit, tag, title } from './ui.js';
import { glyph } from './symbols.js';

function watchForm(app, save) {
  const enabled = app.state.connected && app.state.user.allowInference;
  const threshold = selection('threshold', { 1: '1 人', 2: '2 人', 3: '3 人', 5: '5 人', 10: '10 人' }, '2');
  const online = enabled && check('允许后台调用 DeepSeek 备课一次', 'online', false);
  const start = values => save({ action: 'arm', threshold: Number(values.threshold), online: Boolean(values.online) });
  return box('card watch-setting', box('row', glyph('nodes', 19), title('有新误选时提醒我')),
    p('从现在起，统计首轮练习中出现同类误选的学生。达到人数后，知点会自动备好一份建议。', 'muted'),
    form(start, label('同类误选达到', threshold), online,
      h('small', {}, '七天内触发一次，离开页面后仍有效。默认查本课材料，建议只供教师审阅。'),
      submit('开启一次观察', 'secondary')));
}

function watching(watch, save) {
  const label = { armed: '观察中', queued: '准备中', preparing: '正在备课' }[watch.status];
  const progress = watch.count + ' / ' + watch.threshold + ' 人';
  return box('card watch-setting observed', box('row apart', title('同类误选'), tag(label, 'green')),
    h('strong', {}, progress), h('progress', { max: watch.threshold, value: watch.count, 'aria-label': '同类误选人数' }),
    p('首轮练习按误选类型分别计数。上方显示人数较多的一类，每名学生只计一次。', 'muted'),
    h('small', {}, (watch.online ? '允许在线备课' : '仅使用课包') + ' · ' + date(watch.expires) + ' 前有效'),
    button('停止观察', () => save({ action: 'stop', watch: watch.id }), 'secondary'));
}

export function watchPanel(app, state, data, save) {
  if (state.watch) return watching(state.watch, save);
  if (state.latest?.status === 'pending') return null;
  const room = app.state.rooms.find(item => item.id === data.room);
  const task = room.assignments.find(item => item.lesson === data.lesson);
  return task && !task.closed && (!task.due || task.due > app.state.now) ? watchForm(app, save) : null;
}

// Poll only the lightweight status endpoint while a visible teacher has
// an active rule. The worker and its authorization are independent of this tab.
export function monitor(root, data, previous, update) {
  let timer;
  let stopped = false;
  async function check() {
    if (stopped || !root.isConnected) return;
    if (!document.hidden && !document.body.hasAttribute('aria-busy')) {
      try {
        const { watch } = await api('/teacher/watch/status', data);
        if (stopped || !root.isConnected) return;
        if (JSON.stringify(watch) !== JSON.stringify(previous)) return await update(watch);
      } catch {
        if (stopped) return;
      }
    }
    timer = setTimeout(check, 4000);
  }
  timer = setTimeout(check, 4000);
  return () => { stopped = true; clearTimeout(timer); };
}
