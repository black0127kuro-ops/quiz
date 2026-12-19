// A colour, a shape and a name always travel together, even in a monochrome printout.
(() => {
  'use strict';
  const defaults = ['赤組','青組','緑組','黄組','紫組','オレンジ組','水色組','桃組','紺組','若草組','茶組','銀組'];
  const colors = ['#ff675b','#538bff','#28c397','#ffcf30','#b583ff','#ff9538','#45d5f6','#ff80af','#7481e4','#a2d953','#cf9264','#b4c5df'];
  const symbols = [
    'M12 1l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z',
    'M12 1l10 11-10 11L2 12z',
    'M12 2l10 19H2z',
    'M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20',
    'M14 1 3 14h7l-1 9 12-14h-8z',
    'M3 3h18v18H3z',
    'M12 1l10 6v10l-10 6-10-6V7z',
    'M12 22 3 13C-4 5 7-2 12 6c5-8 16-1 9 7z',
    'M2 5l6 4 4-7 4 7 6-4-3 15H5z',
    'M3 20Q0 3 22 2q0 18-16 19L18 7Z',
    'M2 3l10 6 10-6v9L12 22 2 12z',
    'M12 1l3 8 8 3-8 3-3 8-3-8-8-3 8-3z'
  ];
  const index = team => Math.max(0, colors.findIndex((_, i) => team?.id === 't' + (i + 1)));
  const color = team => colors[index(team)];
  function mark(team) {
    const node = document.createElement('span');
    node.className = 'team-mark';
    node.setAttribute('aria-hidden', 'true');
    node.style.setProperty('--team-color', color(team));
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', symbols[index(team)]);
    svg.append(path);
    node.append(svg);
    return node;
  }
  function badge(team) {
    const node = document.createElement('span');
    node.className = 'team-badge';
    if (team) {
      const label = document.createElement('span');
      label.textContent = team.name;
      node.append(mark(team), label);
    }
    return node;
  }
  function standings(state) {
    const teams = (state?.teams || []).filter(t => t.eligible);
    return teams.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  }
  function teamOf(state, playerId) {
    const id = state?.players?.find(p => p.id === playerId)?.teamId;
    return state?.teams?.find(team => team.id === id);
  }
  window.QuizTeams = { defaults, color, mark, badge, standings, teamOf };
})();
