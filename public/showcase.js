(() => {
  'use strict';

  if (new URLSearchParams(location.search).get('from') === 'guide') {
    const help = document.querySelector('.help-link');
    help.href = '/guide#music';
    help.textContent = '← 使い方に戻る';
  }

  const scenes = [
    { key: 'opening', label: 'オープニング', duration: 2.5, poster: 1.3 },
    { key: 'question', label: '出題', duration: 2, poster: .9, data: { number: '1' } },
    { key: 'buzz', label: '早押し', duration: 1.6, poster: .48, data: { name: 'アオ' } },
    { key: 'correct', label: '正解', duration: 2, poster: .75 },
    { key: 'wrong', label: '不正解', duration: 1.45, poster: .6 },
    { key: 'item', label: 'アイテム発動', duration: 1.75, poster: .72, data: { item: 'シールド' } },
    { key: 'countdown', label: 'カウントダウン', duration: 4, poster: .23 },
    { key: 'roll', label: 'ドラムロール', duration: 2.3, poster: 1.68 },
    { key: 'winner', label: '優勝発表', duration: 3.9, poster: 1.4, data: { name: 'アオ' } }
  ];
  const byId = id => document.getElementById(id);
  const stage = byId('stage');
  const play = byId('play');
  const playAll = byId('play-all');
  const mute = byId('mute');
  const reduce = byId('reduce');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const sound = new Audio();
  let ctx;
  const music = QuizMusic.mount(byId('music-controls'), {
    preview: true,
    context() {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!ctx && Context) ctx = new Context();
      return ctx;
    },
    onStart() { if (playing) pause(); }
  });
  const number = i => String(i + 1).padStart(2, '0');
  const total = scenes.reduce((sum, scene) => sum + scene.duration, 0);
  const buttons = scenes.map((scene, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', scene.label + 'を再生');
    const thumbnail = document.createElement('canvas');
    thumbnail.width = 320;
    thumbnail.height = 180;
    thumbnail.setAttribute('aria-hidden', 'true');
    QuizArt.draw(thumbnail, scene.key, scene.poster, scene.data);
    const length = document.createElement('small');
    length.textContent = scene.duration + ' 秒';
    button.append(thumbnail, scene.label, length);
    button.addEventListener('click', () => start(i, false));
    byId('scenes').append(button);
    return button;
  });

  let index = 0;
  let sequence = false;
  let playing = false;
  let elapsed = 0;
  let frame, lastTick, lastPicture;
  let attempt = 0;
  let silent = false;

  function updateControls() {
    const label = scenes[index].label;
    play.classList.toggle('playing', playing);
    play.querySelector('span').textContent = playing ? '一時停止' : elapsed && elapsed < scenes[index].duration ? '再開' : '再生';
    playAll.querySelector('span').textContent = sequence && elapsed < scenes[index].duration ? '連続再生を停止' : '演出を連続再生';
    byId('now').textContent = number(index) + '　' + label;
    stage.setAttribute('aria-label', index === 0 ? 'クイズハヤオシアの' + label : label);
    buttons.forEach((button, i) => {
      if (i === index) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });
  }

  function paint() {
    const scene = scenes[index];
    let picture = elapsed;
    if (reduce.checked || (!elapsed && (!playing || !sound.readyState))) {
      picture = scene.key === 'countdown' ? Math.floor(Math.min(3, elapsed)) + .45 : scene.poster;
    }
    if (lastPicture !== picture) QuizArt.draw(stage, scene.key, picture, scene.data);
    lastPicture = picture;
    const duration = sequence ? total : scene.duration;
    const time = sequence ? scenes.slice(0, index).reduce((t, item) => t + item.duration, elapsed) : elapsed;
    byId('progress').value = time / duration;
    const digits = sequence || Number.isInteger(duration * 10) ? 1 : 2;
    byId('time').textContent = time.toFixed(digits) + ' / ' + duration.toFixed(digits) + ' 秒';
  }

  function tick(now) {
    const duration = scenes[index].duration;
    // Follow the actual audio clock, then let the final picture breathe after the sound ends.
    if (silent || sound.ended) elapsed += Math.max(0, now - lastTick) / 1000;
    else elapsed = sound.currentTime;
    lastTick = now;
    if (elapsed >= duration) {
      if (sequence && index + 1 < scenes.length) {
        start(index + 1, true);
        return;
      }
      elapsed = duration;
      pause();
    } else {
      frame = requestAnimationFrame(tick);
    }
    paint();
  }

  function pause() {
    attempt++;
    cancelAnimationFrame(frame);
    sound.pause();
    playing = false;
    updateControls();
  }

  function resume() {
    if (music.active) music.stop();
    const id = ++attempt;
    if (!silent && !sound.ended) {
      sound.play().catch(() => {
        if (id !== attempt) return;
        silent = true;
        byId('error').hidden = false;
      });
    }
    playing = true;
    updateControls();
    lastTick = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function start(i, all) {
    cancelAnimationFrame(frame);
    index = i;
    sequence = all;
    elapsed = 0;
    silent = false;
    lastPicture = null;
    byId('error').hidden = true;
    sound.src = '/se/' + number(index) + '-' + scenes[index].key + '.wav';
    sound.volume = .8 * QuizMusic.effects[scenes[index].key];
    resume();
  }

  play.addEventListener('click', () => {
    if (playing) pause();
    else if (!sound.src || elapsed >= scenes[index].duration) start(sequence ? 0 : index, sequence);
    else resume();
  });
  playAll.addEventListener('click', () => {
    if (sequence && elapsed < scenes[index].duration) {
      pause();
      sequence = false;
      elapsed = 0;
      sound.removeAttribute('src');
      sound.load();
      updateControls();
      paint();
    } else start(0, true);
  });
  byId('replay').addEventListener('click', () => start(index, sequence));
  mute.addEventListener('click', () => {
    sound.muted = !sound.muted;
    mute.setAttribute('aria-pressed', String(sound.muted));
    mute.title = sound.muted ? '演出の音を出す' : '演出を消音';
    mute.setAttribute('aria-label',mute.title);
  });
  reduce.addEventListener('change', paint);
  function syncMotion() {
    reduce.checked = motion.matches;
    paint();
  }
  motion.addEventListener('change', syncMotion);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && playing) pause();
  });
  window.addEventListener('pagehide', pause);
  updateControls();
  syncMotion();
})();
