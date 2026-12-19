/* The socket still carries the original eight reaction keys. Only local art is rendered. */
(() => {
  'use strict';
  const layer = document.getElementById('reaction-layer');
  const bar = document.getElementById('reaction-bar');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const face = '<circle cx="32" cy="33" r="25" fill="#ffd34f"/><path d="M13 43Q30 60 51 42Q46 55 32 56Q19 55 13 43" fill="#efa32f" stroke="none"/>';
  const blush = '<path d="M12 37l6 1m28 0 6-1" stroke="#ef8161" stroke-width="4"/>';
  const art = {
    '👏': `
      <path class="rx-rays" d="M26 5l2 6M39 4l-2 7M51 10l-6 5" fill="none" stroke="#3961df" stroke-width="4"/>
      <g class="rx-clap-back">
        <path d="M14 53 6 44l9-10-4-15q0-5 5-3l6 11 12-12q4-2 5 2l-2 5q6-4 7 1l-4 6q5-2 6 2L31 47Z" fill="#ffad3a"/>
        <path d="m18 51-9-10-5 6 10 10Z" fill="#344ed8"/>
      </g>
      <g class="rx-clap-front">
        <path d="m20 49 10-12-4-13q-1-5 4-5l7 11 9-11q4-4 6 1l-5 9 6-6q5-2 5 3l-6 9q4-3 6 1l-9 12q-4 5-12 5l-5 5Z" fill="#ffd34f"/>
        <path d="m18 45 17 12-4 5-17-12Z" fill="#4565ed"/>
        <path d="M37 30q4 2 4 9m6-10-3 4m8 2-3 3" fill="none" stroke-width="2.6"/>
      </g>`,
    '🎉': `
      <g class="rx-shower">
        <path d="M20 22Q14 10 22 8Q27 7 26 14" stroke="#e84632" stroke-width="5" fill="none"/>
        <path d="M40 42q12-7 15-2 2 5-5 6" stroke="#344ed8" stroke-width="5" fill="none"/>
        <path d="m46 5 2 7 7 1-6 5 1 7-6-4-7 3 2-8-5-5 8 1Z" fill="#ffd34f" stroke-width="2.7"/>
        <path d="m8 14 4 5m37 11 7-3M29 27l3-5" stroke="#ef6547" stroke-width="4.5"/>
      </g>
      <path d="M7 56 15 25q2-4 9-1 9 4 15 14 4 6-1 9L10 59Z" fill="#ffd34f"/>
      <path d="M12 36q3 9 14 16l-9 3q-5-3-8-9Z" fill="#344ed8" stroke-width="2.6"/>
      <ellipse cx="28" cy="35" rx="16" ry="5.6" transform="rotate(42 28 35)" fill="#e84632"/>`,
    '😆': `<g class="rx-laugh">${face}${blush}
      <path d="m16 22 9 5-9 3m32-8-9 5 9 3" stroke-width="4" fill="none"/>
      <path d="M18 34q15 4 28 0-2 16-14 16T18 34Z" fill="#151e38"/>
      <path d="M23 37q9 1 18 0l-2 4H25Z" fill="#fff" stroke="none"/>
      <path d="M26 46q6-5 13 0-7 5-13 0" fill="#fa7b79" stroke="none"/></g>`,
    '😱': `<g class="rx-gasp">${face}
      <path d="M11 24Q21 3 42 12q7 2 11 12-18-5-42 0Z" stroke="none" fill="#76b4f1"/>
      <ellipse cx="22" cy="28" rx="6" ry="8" fill="#fff"/><ellipse cx="42" cy="28" rx="6" ry="8" fill="#fff"/>
      <path d="M22 26v4m20-4v4" stroke-width="4"/><ellipse cx="32" cy="44" rx="5" ry="8" fill="#151e38"/>
      <path d="M17 54Q5 49 6 35q3-6 6 1l7 9 2 11Zm30 0q12-5 11-19-3-6-6 1l-7 9-2 11Z" fill="#ffdf77"/></g>`,
    '🤔': `<g class="rx-ponder">${face}
      <path d="M14 22q6-6 12-3m10 6 11-3M21 27v3m19 0v3m-17 9q8-5 16 0" fill="none" stroke-width="3.6"/>
      <path d="m37 59-8-1q-7-2-6-7l-8-2q-6-3-2-7l18 3 9-6q6-2 5 3l-6 7q3 7-2 10Z" fill="#ffe590"/>
      <path d="m26 51 6 1" fill="none" stroke-width="2.5"/></g>`,
    '💡': `
      <path class="rx-rays" d="M32 3v4M11 9l4 5M4 28h6m44 0h6m-7-19-4 5M9 45l5-4m41 4-5-4" stroke="#edaa22" stroke-width="4"/>
      <path d="M23 46c0-6-9-8-9-18a18 18 0 0 1 36 0c0 10-9 12-9 18Z" fill="#ffd34f"/>
      <path d="M21 25q1-6 7-7" fill="none" stroke="#fff9dc" stroke-width="4"/>
      <path d="M25 30v2m14-2v2m-10 4q3 4 6 0" fill="none" stroke-width="3"/>
      <path d="M23 46h18l-2 10-7 5-7-5Z" fill="#7ea8ff"/><path d="M25 51h14" stroke-width="2.5"/>`,
    '🔥': `<g class="rx-flame">
      <path d="M30 59Q6 56 10 35q1-7 8-13 0 6 4 9Q20 13 34 4q0 9 9 16l4-6q1 9 6 17 9 24-16 28Z" fill="#e84632"/>
      <path d="M22 51q-4-7 0-14l5 3q-1-8 7-16 1 6 7 11 9 11-1 19-10 5-18-3Z" fill="#ffd34f" stroke="none"/>
      <path d="m25 40 4 3m12-3-4 3m-8 6q4 3 8-1" fill="none" stroke-width="3"/></g>`,
    '💯': `<g class="rx-stamp">
      <path d="M10 45q21-4 44 0M20 53q11-3 27 0" stroke="#e84632" stroke-width="5" fill="none"/>
      <path d="m5 22 8-5-3 20M29 16c-8-1-13 22-6 22 9 0 15-22 6-22Zm21 0c-8-1-14 22-6 22s15-22 6-22Z" stroke="#e84632" stroke-width="5.7" fill="none"/>
      <path d="M19 7l-1 3m8-5-1 4m8-2-2 3" stroke="#344ed8" stroke-width="3"/></g>`
  };
  function sticker(key) {
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 64 64');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('class', 'rx-art');
    icon.innerHTML = art[key];
    return icon;
  }
  for (const button of bar?.querySelectorAll('[data-emoji]') || []) {
    const key = button.dataset.emoji;
    if (Object.hasOwn(art, key)) button.replaceChildren(sticker(key));
    button.title = button.getAttribute('aria-label') || '';
  }
  let lane = 0;
  function play(key, nickname, count = 1) {
    if (!layer || !Object.hasOwn(art, key) || document.hidden) return;
    while (layer.childElementCount >= 8) layer.firstElementChild.remove();
    const bubble = document.createElement('span');
    bubble.className = 'rx-flight';
    bubble.title = nickname || '';
    const side = lane % 2 === 0 ? 'left' : 'right';
    bubble.style[side] = [3, 12, 20, 28][Math.floor(lane / 2)] + '%';
    bubble.style.setProperty('--dx', side === 'left' ? '5vw' : '-5vw');
    lane = (lane + 1) % 8;
    bubble.append(sticker(key));
    if (count > 1) {
      const total = document.createElement('b');
      total.className = 'rx-count';
      total.textContent = '×' + count;
      bubble.append(total);
    }
    layer.append(bubble);
    setTimeout(() => bubble.remove(), reduced.matches ? 1000 : 2600);
  }
  window.QuizReactions = { play };
})();
