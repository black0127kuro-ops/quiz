(() => {
  for (const tour of document.querySelectorAll('.tour')) {
    const image = tour.querySelector('img');
    const buttons = tour.querySelectorAll('button[data-example]');
    for (const button of buttons) {
      button.addEventListener('click', () => {
        for (const step of buttons) {
          step.setAttribute('aria-pressed', String(step === button));
          step.nextElementSibling.hidden = step !== button;
        }
        image.alt = button.dataset.alt;
        image.src = '/walkthrough/' + button.dataset.example + '.webp';
      });
    }
  }
  const sampler = document.getElementById('button-sampler');
  for (const skin of window.QuizBuzzerArt?.skins || []) {
    const button = document.createElement('button');
    button.type = 'button';
    button.append(QuizBuzzerArt.create(skin.id), skin.label);
    const press = window.bindBuzzerPress?.(button);
    button.addEventListener('pointerdown', event => { if (event.isPrimary && event.button === 0) press?.(event); });
    button.addEventListener('click', event => { if (!event.detail) press?.(event); });
    sampler.append(button);
  }
  if (!window.QuizBuzzerArt) sampler.closest('figure').hidden = true;
  const list = document.getElementById('items-guide-table');
  const choice = document.getElementById('animation-choice');
  const use = document.getElementById('preview-use');
  const effect = document.getElementById('preview-effect');
  const sample = window.QuizItemArt && window.QuizItemMotion?.mount(document.getElementById('animation-sample'));
  sample?.setEnabled(true);
  const catalog = window.ITEM_CATALOG || [];
  if (!catalog.length) {
    document.getElementById('item-animations').hidden = true;
    const unavailable = document.createElement('dd');
    unavailable.textContent = 'アイテム一覧を読み込めませんでした。ページを再読み込みしてください。';
    list.append(unavailable);
  } else if (!sample) {
    for (const part of document.querySelectorAll('#item-animations h4, .animation-demo__stage, .animation-demo__controls')) {
      part.hidden = true;
    }
  }
  function describeItem(element, item, description = item.desc) {
    element.replaceChildren();
    function label(className, text) {
      const badge = document.createElement('span');
      badge.className = className;
      badge.textContent = text;
      element.append(badge, ' ');
    }
    if (item.individualOnly) label('item-individual', '個人戦専用');
    else label('item-shared', 'チーム戦でも使える');
    if (item.teamBonus) label('item-bonus', '得点ボーナス');
    element.append(description);
  }
  const groups = [catalog.filter(item => !item.individualOnly), catalog.filter(item => item.individualOnly)];
  groups.forEach((items, index) => {
    const group = document.createElement('optgroup');
    group.label = (index ? '個人戦専用' : '個人戦・チーム戦共通') + '（' + items.length + '種）';
    for (const item of items) group.append(new Option(item.name, item.id));
    choice.append(group);
  });
  for (const item of groups.flat()) {
    const term = document.createElement('dt');
    const preview = document.createElement('button');
    preview.type = 'button';
    preview.textContent = item.name;
    preview.setAttribute('aria-label', item.name + 'の演出を再生');
    preview.addEventListener('click', () => {
      choice.value = item.id;
      selectItem();
      choice.focus({ preventScroll: true });
      document.getElementById('item-animations').scrollIntoView({ block: 'center' });
      replay(effectPhase());
    });
    const detail = document.createElement('dd');
    const limit = item.once ? 1 : item.maxUses;
    const count = document.createElement('small');
    count.textContent = limit + '回まで';
    if (window.QuizItemArt) term.append(QuizItemArt.icon(item.id));
    term.append(preview, count);
    describeItem(detail, item);
    list.append(term, detail);
  }

  function effectPhase() {
    return choice.value === 'shield' ? 'block' : 'activate';
  }
  function selectItem() {
    const item = catalog.find(entry => entry.id === choice.value);
    if (!item) return;
    describeItem(document.getElementById('animation-description'), item);
    effect.textContent = item.id === 'shield' ? '防御時を再生' : '発動時を再生';
    sample?.showPreview(item.id, effectPhase());
  }
  function replay(phase) {
    if (!sample) return;
    sample.showPreview(choice.value, phase);
    sample.play({ itemId: choice.value, phase });
  }
  choice.addEventListener('change', selectItem);
  use.addEventListener('click', () => replay('use'));
  effect.addEventListener('click', () => replay(effectPhase()));
  selectItem();

  // Load the original two-view artwork only when a visitor opens the comparison.
  const $ = id => document.getElementById(id);
  const theatre = $('item-theatre');
  const play = $('theatre-play');
  const sound = $('theatre-sound');
  const seek = $('theatre-seek');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let film, scene, frame, started, audio, source;
  let elapsed = 0, playing = false, audible = false, request = 0;

  function silence() {
    if (!source) return;
    source.stop();
    source.disconnect();
    source = null;
  }
  function soundLabel() {
    sound.setAttribute('aria-pressed', String(audible));
    sound.textContent = sound.disabled ? '音声なし' : audible ? '効果音 オン' : '効果音 オフ';
  }
  function playSound() {
    silence();
    if (!audible || !playing) return;
    try {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      const channels = film.itemSound(film.effects[scene].id);
      const buffer = audio.createBuffer(2, channels[0].length, 44100);
      channels.forEach((samples, i) => buffer.copyToChannel(samples, i));
      source = audio.createBufferSource();
      source.buffer = buffer;
      source.connect(audio.destination);
      source.start(0, elapsed);
    } catch {
      source = null;
      audible = false;
      sound.disabled = true;
      soundLabel();
    }
  }
  function draw(poster = false) {
    const t = poster ? (choice.value === 'flash' ? 1.1 : 2.03) : elapsed;
    film.paint($('theatre-use'), scene, t, false);
    film.paint($('theatre-hit'), scene, t, true);
    seek.value = elapsed;
    $('theatre-time').textContent = elapsed.toFixed(1) + ' / ' + film.duration.toFixed(1);
  }
  function pause() {
    playing = false;
    cancelAnimationFrame(frame);
    silence();
    play.textContent = elapsed >= film?.duration ? 'もう一度' : elapsed > 0 ? '再開' : '再生';
  }
  function tick(now) {
    if (!playing || !theatre.open) return;
    const time = Math.min(film.duration, Math.max(0, (now - started) / 1000));
    if (time - elapsed >= 1 / 40 || time === film.duration) {
      elapsed = time;
      draw();
    }
    if (elapsed === film.duration) pause();
    else frame = requestAnimationFrame(tick);
  }
  function run() {
    if (playing || document.hidden || !theatre.open) return;
    if (elapsed >= film.duration) elapsed = 0;
    playing = true;
    play.textContent = '一時停止';
    playSound();
    started = performance.now() - elapsed * 1000;
    draw();
    frame = requestAnimationFrame(tick);
  }
  function showScene() {
    elapsed = 0;
    pause();
    const item = catalog.find(entry => entry.id === choice.value);
    $('theatre-title').textContent = item.name;
    $('theatre-index').textContent = (choice.selectedIndex + 1) + ' / ' + catalog.length;
    scene = film.effects.findIndex(entry => entry.id === item.id);
    const effect = film.effects[scene];
    $('theatre-action').textContent = effect.use;
    $('theatre-role').textContent = effect.role;
    $('theatre-result').textContent = effect.hit;
    $('theatre-role').classList.toggle('friendly', effect.role !== '受けた人');
    describeItem($('theatre-description'), item, effect.desc);
    seek.max = film.duration;
    if (reduced.matches || document.hidden) draw(true);
    else run();
  }
  function stepScene(by) {
    if (!film || $('theatre-player').hidden) return;
    choice.selectedIndex = (choice.selectedIndex + by + catalog.length) % catalog.length;
    selectItem();
    showScene();
  }
  $('preview-pair').addEventListener('click', async () => {
    const ticket = ++request;
    selectItem();
    $('theatre-title').textContent = choice.selectedOptions[0].text;
    $('theatre-index').textContent = (choice.selectedIndex + 1) + ' / ' + catalog.length;
    $('theatre-description').textContent = '';
    $('theatre-player').hidden = true;
    const loading = $('theatre-loading');
    loading.hidden = false;
    loading.textContent = '演出を読み込んでいます。';
    theatre.showModal();
    try {
      film ??= await import('/guide-effects.mjs?v=motion2');
      if (ticket !== request || !theatre.open) return;
      showScene();
      loading.hidden = true;
      $('theatre-player').hidden = false;
    } catch {
      pause();
      loading.textContent = '演出を読み込めませんでした。一度閉じて、もう一度お試しください。';
    }
  });
  $('theatre-prev').addEventListener('click', () => stepScene(-1));
  $('theatre-next').addEventListener('click', () => stepScene(1));
  $('theatre-close').addEventListener('click', () => theatre.close());
  play.addEventListener('click', () => playing ? pause() : run());
  sound.addEventListener('click', () => {
    audible = !audible;
    soundLabel();
    if (!playing && audible && !reduced.matches && elapsed >= film.duration) run();
    else playSound();
  });
  seek.addEventListener('input', () => {
    elapsed = Number(seek.value);
    pause();
    draw();
  });
  theatre.addEventListener('close', () => {
    request++;
    pause();
    if (audio) audio.close().catch(() => {});
    audio = null;
    audible = false;
    soundLabel();
  });
  theatre.addEventListener('click', event => {
    if (event.target === theatre) theatre.close();
  });
  reduced.addEventListener('change', () => { if (reduced.matches) pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('pagehide', pause);

  async function loadSpotPractice() {
    const feedback = document.getElementById('spot-feedback');
    const reset = document.getElementById('spot-reset');
    const reveal = document.getElementById('spot-reveal');
    if (!window.QuizAnswerBoard || !window.QuizAnswerFormats) {
      feedback.textContent = '練習の準備ができませんでした。ページを再読み込みしてください。';
      return;
    }
    feedback.textContent = '練習問題を読み込んでいます。';
    try {
      // The downloadable set includes a second, embedded copy of harbor.webp.
      // The practice view only needs the target coordinates and explanation.
      const response = await fetch('/examples/answer-formats.json?practice=1');
      if (!response.ok) throw new Error();
      const { questions } = await response.json();
      const question = questions.find(q => q.format?.type === 'point');
      if (!question) throw new Error();
      const prompt = { ...QuizAnswerFormats.publicFormat(question), image: '/examples/harbor.webp' };
      let attempt = 1;
      function showAnswer(correct) {
        board.update(prompt, 1, null, QuizAnswerFormats.solution(question));
        feedback.textContent = (correct ? '3か所とも正解です。' : '') + question.explanation;
        reveal.hidden = true;
        reset.hidden = false;
        reset.focus({ preventScroll: true });
      }
      const root = document.getElementById('practice-spots');
      const board = QuizAnswerBoard.mount(root, value => {
        if (QuizAnswerFormats.grade(question, value)) return showAnswer(true);
        feedback.textContent = '違う場所に印がついています。「最後を取り消す」で選び直せます。';
      });
      feedback.textContent = '';
      root.addEventListener('click', () => { if (reset.hidden) feedback.textContent = ''; });
      reveal.addEventListener('click', () => showAnswer(false));
      reveal.hidden = false;
      reset.addEventListener('click', () => {
        reset.hidden = true;
        reveal.hidden = false;
        feedback.textContent = '';
        board.update(prompt, 1, ++attempt);
        board.focus();
      });
      board.update(prompt, 1, attempt);
    } catch {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'btn ghost';
      retry.textContent = 'もう一度読み込む';
      retry.addEventListener('click', loadSpotPractice, { once: true });
      feedback.replaceChildren('練習問題を読み込めませんでした。', retry);
    }
  }
  if (location.hash === '#spot-practice' || !window.IntersectionObserver) {
    loadSpotPractice();
  } else {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      loadSpotPractice();
    }, { rootMargin: '480px 0px' });
    observer.observe($('spot-practice'));
  }
})();
