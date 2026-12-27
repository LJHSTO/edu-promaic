// These two OpenMAIC widgets have coupled controls. Snapshot their *effective*
// values together after a completed action, including a drag on the plot.
function labBridge() {
  const { window, document } = globalThis;
  const sliders = Array.from(document.querySelectorAll('input[type=range]'));
  const [a, b] = sliders;
  const secant = a.id === 'x1-slider';
  const post = (type, data = {}) => window.parent.postMessage({ type, ...data }, '*');
  const animation = () => document.querySelector('#main-btn.running');
  function apply(control, value) {
    control.value = String(value);
    control.dispatchEvent(new window.Event('input', { bubbles: true }));
  }
  function restore(pair) {
    if (!pair?.every(Number.isFinite) || pair.length !== 2) return;
    animation()?.click();
    // Set the upper end first so restoring a disjoint interval cannot clamp
    // the left end against the previous upper end.
    if (secant) apply(b, 3);
    apply(a, pair[0]);
    apply(b, pair[1]);
  }
  function read(gesture, token) {
    const pair = sliders.map(control => Number(control.value));
    // Canvas drags produce continuous positions. Snap the actual graph to the
    // same ticks used by both the keyboard and the server before recording.
    if (secant && pair[1] - pair[0] < 0.14999) {
      pair[0] = Math.max(-3, pair[1] - 0.15);
      pair[1] = Math.max(pair[1], pair[0] + 0.15);
    }
    restore(pair);
    post('promaic:reading', { input: sliders.map(control => Number(control.value)), gesture, token });
  }
  function receive({ data, source }) {
    if (source !== window.parent) return;
    if (data?.type === 'promaic:resume') restore(sliders.map(slider => data.parameters?.[slider.id]));
    else if (data?.type === 'promaic:measure') {
      if (Array.isArray(data.input)) restore(data.input);
      read(false, data.token);
    }
  }
  function commit(event) {
    if (!event.isTrusted) return;
    if (animation() && !sliders.includes(event.target)) return post('promaic:adjusting');
    read(true);
  }
  function listen() {
    let dragging = false;
    const adjusting = () => post('promaic:adjusting');
    for (const control of sliders) {
      control.addEventListener('input', event => { if (event.isTrusted) adjusting(); });
      control.addEventListener('change', commit);
    }
    document.addEventListener('pointerdown', e => {
      dragging = e.target.matches('canvas');
      if (dragging) adjusting();
    }, true);
    document.addEventListener('pointerup', e => {
      if (dragging && e.pointerType === 'mouse') commit(e);
      dragging = false;
    });
    document.addEventListener('touchend', e => { if (e.target.matches('canvas')) commit(e); });
    document.addEventListener('click', e => {
      if (e.target.closest('.preset-btn, #reset-btn, #main-btn')) commit(e);
    });
    document.addEventListener('keydown', e => { if (['KeyR', 'Space'].includes(e.code)) commit(e); });
    post('promaic:activity-ready');
  }
  window.addEventListener('message', receive);
  window.addEventListener('load', listen, { once: true });
}

export const pairedAdapter = '<script>(' + labBridge.toString() + ')()</script>';
