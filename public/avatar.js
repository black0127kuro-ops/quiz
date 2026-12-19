// Only four local palette indices travel with a seat. No user-supplied markup.
window.QuizAvatar = (() => {
  const art = window.QuizAvatarArt;
  const pictures = new Map();
  const has = player => Boolean(art?.valid(player?.avatar));
  function source(code) {
    if (!art?.valid(code)) return '';
    if (!pictures.has(code)) {
      if (pictures.size >= 128) pictures.delete(pictures.keys().next().value);
      pictures.set(code, 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(art.svg(code)));
    }
    return pictures.get(code);
  }
  function badge(player, size = 32) {
    const span = document.createElement('span');
    span.setAttribute('aria-hidden', 'true');
    span.className = 'avatar-badge';
    span.style.setProperty('--badge-base', typeof size === 'number' ? size + 'px' : size);
    if (has(player)) {
      const image = new Image();
      image.alt = '';
      image.draggable = false;
      image.src = source(player.avatar);
      span.dataset.avatar = player.avatar;
      span.append(image);
    } else {
      span.classList.add('avatar-letter');
      const letter = document.createElement('span');
      letter.textContent = Array.from(player?.nickname?.trim() || '？')[0];
      span.append(letter);
    }
    return span;
  }
  return { has, badge, source };
})();
