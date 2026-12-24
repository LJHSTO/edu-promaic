import { api, box, button, by, details, download, form, groupCode, h, input, label, notify, p, showDialog, submit, tag, title } from './ui.js';

export function proofField(enabled = false) {
  const field = input('proof', { type: 'password', autocomplete: 'one-time-code', autocapitalize: 'characters', spellcheck: 'false',
    minlength: 6, maxlength: 32, placeholder: '6 位动态码或一次性备用码' });
  const panel = label('二次验证', field, '等待新一组数字后再登录。手机不在身边时可用备用码。');
  field.disabled = panel.hidden = !enabled;
  const reveal = () => {
    panel.hidden = field.disabled = false;
    field.focus();
  };
  return { panel, reveal };
}

// Render the server-generated binary matrix locally. No remote QR service,
// image URL or third-party script receives the enrollment secret.
function qrCanvas(matrix) {
  const side = matrix.length * 5;
  const canvas = h('canvas', { width: side, height: side, class: 'factor-qr', role: 'img', 'aria-label': '验证器二维码，下面也可查看手动设置密钥' });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, side, side);
  ctx.fillStyle = '#111827';
  matrix.forEach((line, y) => [...line].forEach((pixel, x) => {
    if (pixel === '1') ctx.fillRect(x * 5, y * 5, 5, 5);
  }));
  return canvas;
}

function displayBackups(codes) {
  const list = codes.map(groupCode);
  const save = () => download('知点-二次验证备用码.txt', [
    '知点 ProMAIC · 二次验证备用码', location.origin + location.pathname,
    '每行可用一次。登录仍需密码。请离线保存，与账号恢复码分开保管。', ...list
  ].join('\n'));
  showDialog('保存二次验证备用码',
    p('新备用码只显示这一次，每行可用一次。旧备用码与其他设备上的登录已失效。'),
    p('换手机时，用密码和一行备用码登录。忘记密码还需要账号恢复码。请分开保管。', 'muted'),
    box('factor-list', list.map(code => h('code', {}, code))),
    box('row', button('下载备用码', save), button('我已保存', () => by('modal').close(), 'secondary')));
}

async function saved(app, result) {
  const status = await api('/state');
  if (!status.user) return app.refresh();
  if (app.state.user.security.restricted) await app.home();
  else {
    app.state.user.security = status.user.security;
    app.state.devices = status.devices;
  }
  if (result.backups) return displayBackups(result.backups);
  by('modal').close();
  notify('二次验证已关闭，其他设备已退出。');
}

function bind(app, setup) {
  const field = input('proof', { autocomplete: 'one-time-code', inputmode: 'numeric', pattern: '[0-9]{6}', maxlength: 6, placeholder: '6 位数字' });
  const confirm = form(async data => {
    const result = await api('/factor', { action: 'enable', ticket: setup.ticket, proof: data.proof });
    await saved(app, result);
  }, label('验证器动态码', field), submit('确认启用'));
  showDialog('绑定验证器', p('请在 5 分钟内，用支持 SHA-256 的验证器扫描下图，再输入当前动态码。请勿分享二维码或密钥。'),
    qrCanvas(setup.matrix), details('手动设置密钥', p('按时间生成 · SHA-256 · 每 30 秒更新 · 6 位数字'), h('code', { class: 'recovery' }, setup.seed)),
    confirm);
  by('modal').scrollTop = 0;
  const timer = setTimeout(() => {
    if (!confirm.isConnected) return;
    by('modal').close();
    notify('本次设置已过期，请重新打开账号设置。');
  }, 300_000);
  by('modal').addEventListener('close', () => clearTimeout(timer), { once: true });
}

function changeFactor(app, action) {
  const labels = { setup: '继续设置', renew: '生成新备用码', disable: '确认关闭二次验证' };
  const warning = { setup: '先核对当前密码。确认动态码后才会启用。', renew: '新码生成后，所有旧备用码立即失效，其他设备退出登录。',
    disable: '关闭后，用密码即可登录。当前所有备用码将失效，其他设备也会退出。' };
  const current = input('current', { type: 'password', autocomplete: 'current-password', maxlength: 128 });
  const editor = form(async data => {
    const result = await api('/factor', { action, ...data });
    if (action === 'setup') return bind(app, result);
    await saved(app, result);
  }, label('当前密码', current), action !== 'setup' && proofField(true).panel, submit(labels[action], action === 'disable' ? 'secondary danger' : 'primary'));
  showDialog('二次验证', p(warning[action]), editor);
  current.focus();
}

export function securityPanel(app) {
  const { enabled, required, remaining } = app.state.user.security;
  return box('factor-panel', box('row', title('二次验证', 3), tag(enabled ? '已启用' : required ? '需要设置' : '可选', enabled ? 'green' : '')),
    enabled ? p('登录和找回密码时还需动态码或备用码。剩余 ' + remaining + ' 枚备用码。') :
      p('绑定后，换设备登录时需要密码和验证器动态码。请准备好验证器，并离线保存备用码。'),
    enabled ? box('row', button('更新备用码', () => changeFactor(app, 'renew'), 'secondary'),
      !required && button('关闭二次验证', () => changeFactor(app, 'disable'), 'plain danger')) :
      button('设置验证器', () => changeFactor(app, 'setup'), 'secondary'));
}
