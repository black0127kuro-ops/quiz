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
})();
