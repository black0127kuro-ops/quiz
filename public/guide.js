(() => {
  const list = document.getElementById('items-guide-table');
  for (const item of window.ITEM_CATALOG || []) {
    const term = document.createElement('dt');
    term.textContent = item.name;
    const detail = document.createElement('dd');
    detail.textContent = item.desc + (item.once ? '（1試合に1回）' : '');
    list.append(term, detail);
  }
})();
