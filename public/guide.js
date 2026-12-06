(() => {
  const list = document.getElementById('items-guide-table');
  for (const item of window.ITEM_CATALOG || []) {
    const term = document.createElement('dt');
    term.textContent = item.name;
    const detail = document.createElement('dd');
    const limit = item.once ? 1 : item.maxUses;
    detail.textContent = item.desc + ' 1人につき1試合' + limit + '回まで。';
    list.append(term, detail);
  }
})();
