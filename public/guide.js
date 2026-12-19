(() => {
  const list = document.getElementById('items-guide-table');
  const choice = document.getElementById('animation-choice');
  const use = document.getElementById('preview-use');
  const effect = document.getElementById('preview-effect');
  const sample = window.QuizItemMotion.mount(document.getElementById('animation-sample'));
  sample.setEnabled(true);
  for (const item of window.ITEM_CATALOG || []) {
    choice.add(new Option(item.name, item.id));
    const term = document.createElement('dt');
    term.textContent = item.name;
    const detail = document.createElement('dd');
    const limit = item.once ? 1 : item.maxUses;
    detail.textContent = item.desc + ' 1人につき1試合' + limit + '回まで。';
    list.append(term, detail);
  }

  function effectPhase() {
    return choice.value === 'shield' ? 'block' : 'activate';
  }
  function selectItem() {
    const item = window.ITEM_CATALOG.find(entry => entry.id === choice.value);
    document.getElementById('animation-description').textContent = item.desc;
    effect.textContent = item.id === 'shield' ? '防御時を再生' : '発動時を再生';
    sample.showPreview(item.id, effectPhase());
  }
  function replay(phase) {
    sample.showPreview(choice.value, phase);
    sample.play({ itemId: choice.value, phase });
  }
  choice.addEventListener('change', selectItem);
  use.addEventListener('click', () => replay('use'));
  effect.addEventListener('click', () => replay(effectPhase()));
  selectItem();

  async function loadSpotPractice() {
    const feedback = document.getElementById('spot-feedback');
    const reset = document.getElementById('spot-reset');
    const reveal = document.getElementById('spot-reveal');
    try {
      const response = await fetch('/examples/answer-formats.json');
      if (!response.ok) throw new Error();
      const { questions } = await response.json();
      const question = questions.find(q => q.format?.type === 'point');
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
      feedback.textContent = '練習問題を読み込めませんでした。ページを再読み込みしてください。';
    }
  }
  loadSpotPractice();
})();
