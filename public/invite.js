// Only the public origin and four digits belong in an invitation.
window.QuizInvite = (() => {
  const el = id => document.getElementById(id);
  const local = /^(localhost|127\..*|\[::1\]|0\.0\.0\.0)$/i.test(location.hostname);
  function link(code) {
    if (local || !/^\d{4}$/.test(code)) return '';
    return location.origin + '/?code=' + code;
  }
  async function picture(img, url) {
    img.removeAttribute('src');
    if (!url) return false;
    try {
      const { renderSVG } = await import('/vendor/uqr.mjs');
      const svg = renderSVG(url, { border: 4, ecc: 'M', blackColor: '#101a3b' });
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      await img.decode();
      return true;
    } catch { return false; }
  }
  function forHost(code, openModal) {
    const trigger = el('invite');
    const field = el('invite-url');
    const feedback = el('invite-feedback');
    const img = el('invite-image');
    const url = link(code);
    el('invite-code').textContent = code;
    field.value = url;
    el('invite-tools').hidden = !url;
    if (!url) el('invite-note').textContent = 'このパソコン専用のアドレスで開いています。起動画面にある同じWi-Fi用のアドレスと、部屋番号を伝えてください。';
    trigger.addEventListener('click', async () => {
      feedback.textContent = '';
      openModal('invite-dialog');
      if (url && img.hidden) {
        img.hidden = !(await picture(img, url));
        el('invite-note').textContent = img.hidden ? '参加用リンクを参加者に送ってください。' : 'スマホで読み取ると、部屋番号が入った参加画面が開きます。';
      }
    });
    field.addEventListener('click', () => field.select());
    el('invite-copy').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(url);
        feedback.textContent = '参加用リンクをコピーしました。';
      } catch {
        field.focus();
        field.select();
        feedback.textContent = '選択されたリンクをコピーしてください。';
      }
    });
    return trigger;
  }
  async function forAudience(code) {
    const box = el('aud-invite');
    const address = el('site-address');
    address.textContent = local ? '起動画面のLAN用アドレス' : location.host;
    box.hidden = true;
    if (await picture(box.querySelector('img'), link(code))) box.hidden = false;
  }
  return { forHost, forAudience };
})();
