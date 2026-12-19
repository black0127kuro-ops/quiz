// Press feedback is independent of the quiz. A successful buzz immediately disables
// the control, so :active alone cannot represent a held button.
window.bindBuzzerPress = function (button) {
  let pointerId = null, key = '', releaseAt = 0, timer;
  function reset() {
    clearTimeout(timer);
    pointerId = null;
    key = '';
    button.classList.remove('is-pressed');
  }
  function release() {
    if (pointerId !== null || key) return;
    const remaining = releaseAt - performance.now();
    if (remaining > 0) timer = setTimeout(reset, remaining);
    else reset();
  }
  function press(event) {
    clearTimeout(timer);
    // Keep even the quickest tap visible for a few frames.
    releaseAt = performance.now() + 95;
    button.classList.add('is-pressed');
    if (event.type === 'pointerdown') {
      pointerId = event.pointerId;
      if (button.hasPointerCapture && !button.hasPointerCapture(pointerId)) {
        try { button.setPointerCapture(pointerId); } catch { /* Already released. */ }
      }
    } else if (event.type === 'keydown') key = event.code;
    else release();
  }
  function endPointer(event) {
    if (event.pointerId !== pointerId) return;
    pointerId = null;
    release();
  }
  window.addEventListener('pointerup', endPointer, true);
  window.addEventListener('pointercancel', endPointer, true);
  button.addEventListener('lostpointercapture', endPointer);
  window.addEventListener('keyup', event => {
    if (!key || event.code !== key) return;
    key = '';
    release();
  }, true);
  window.addEventListener('blur', reset);
  window.addEventListener('pagehide', reset);
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
  return press;
};
