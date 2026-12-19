(() => {
  const catalog = new Map((window.ITEM_CATALOG || []).map(item => [item.id, item.name]));
  const groups = new WeakMap();
  function addGrant(list, msg) {
    const { itemId, playerId, nickname, question } = msg.grant;
    let group = groups.get(list.lastElementChild);
    if (!group || msg.at - group.at > 60000 || group.scope !== msg.scope ||
        group.question !== question || group.count >= 20) {
      const section = document.createElement('section');
      section.className = 'grant-log';
      const heading = document.createElement('strong');
      section.append(heading);
      group = { section, heading, scope: msg.scope, question, rows: new Map(), count: 0 };
      groups.set(section, group);
      list.append(section);
    }
    group.at = msg.at;
    group.count++;
    group.heading.textContent = (msg.scope === 'private' ? '非公開の配布' : 'アイテム配布') + '　' + group.count + '個';
    const key = playerId + '/' + itemId;
    let entry = group.rows.get(key);
    if (!entry) {
      const row = document.createElement('div');
      const name = document.createElement('b');
      name.textContent = nickname;
      const label = document.createElement('span');
      row.append(name, QuizItemArt.icon(itemId), label);
      group.section.append(row);
      entry = { label, quantity: 0 };
      group.rows.set(key, entry);
    }
    entry.quantity++;
    entry.label.textContent = catalog.get(itemId) + (entry.quantity > 1 ? ' ×' + entry.quantity : '');
  }
  function append(list, msg) {
    if (!msg?.text) return;
    if (msg.grant && catalog.has(msg.grant.itemId) && window.QuizItemArt) addGrant(list, msg);
    else {
      const line = document.createElement('div');
      line.className = 'item-feed-msg ' + (msg.scope === 'private' ? 'item-feed-private' : 'item-feed-public');
      line.textContent = msg.text;
      list.append(line);
    }
    while (list.childElementCount > 25) list.firstElementChild.remove();
    list.scrollTop = list.scrollHeight;
  }
  window.QuizItemLog = { append };
})();
