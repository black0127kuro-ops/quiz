'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const catalog = require('../public/items-catalog');
const script = readFileSync(require.resolve('../public/item-motion'), 'utf8');

// Exercise the same controller as the player, host and projector. The virtual
// clock lets simultaneous effects, hidden tabs and reduced motion be deterministic.
function mount() {
  let now = 0, visual, scheduled, frame, visibility, change;
  const reduced = { matches: false, addEventListener(_name, fn) { change = fn; } };
  const node = () => ({
    dataset: {}, classList: { add() {} }, children: [], setAttribute() {},
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    getContext: () => ({}),
    getBoundingClientRect: () => ({ width: 160, height: 90 })
  });
  const root = node();
  const document = {
    createElement: node, hidden: false,
    addEventListener(_name, fn) { visibility = fn; }
  };
  const art = { prepare() {}, frame(_c, event, position) { visual = { ...event, position }; } };
  const window = { QuizItemArt: art };
  vm.runInNewContext(script, {
    window, document, ITEM_CATALOG: catalog, QuizItemArt: art,
    matchMedia: () => reduced, performance: { now: () => now },
    requestAnimationFrame(fn) { frame = fn; return 1; }, cancelAnimationFrame() { frame = null; },
    setTimeout(fn, ms) { scheduled = () => { now += ms; fn(); }; return 1; },
    clearTimeout() { scheduled = null; }
  });
  const motion = window.QuizItemMotion.mount(root);
  motion.setEnabled(true);
  return {
    root, motion,
    send(itemId, fields) {
      motion.play({ itemId, actorId: 'caster', phase: 'activate', ...fields });
      return visual;
    },
    get label() { return root.children[1].children[0].textContent; },
    get view() { return root.dataset.view; },
    get hasFrames() { return Boolean(frame); },
    end() { scheduled(); },
    hide() { document.hidden = true; visibility(); },
    reduce() { reduced.matches = true; change(); }
  };
}

test('all 16 items have a use illustration and a distinct outcome for the affected seat', () => {
  const seat = mount();
  for (const { id } of catalog) {
    const use = seat.send(id, { phase: 'use' });
    assert.equal(use.hit, false, id);
    assert.ok(use.summary, id);
    seat.end();
    const outcome = seat.send(id, {
      phase: id === 'shield' ? 'block' : 'activate',
      viewerId: 'target', targetId: 'target'
    });
    assert.equal(outcome.hit, true, id);
    assert.ok(outcome.summary, id);
    assert.notEqual(outcome.kind, use.kind, id);
    seat.end();
  }
});

test('observers and bystanders never see themselves as victims, and score examples stay in help', () => {
  const seat = mount();
  for (const item of ['mirror', 'slow2x', 'timestop', 'delay5', 'flip', 'flash']) {
    assert.equal(seat.send(item).kind, 'outgoing');
    seat.end();
    assert.equal(seat.send(item, { viewerId: 'caster' }).kind, 'outgoing');
    seat.end();
    assert.equal(seat.send(item, { viewerId: 'affected' }).kind, 'incoming');
    seat.end();
  }
  for (const item of ['tax_leader', 'steal_loud', 'swap_leader', 'snipe']) {
    assert.equal(seat.send(item, { viewerId: 'other', targetId: 'leader' }).kind, 'outgoing');
    seat.end();
    assert.equal(seat.send(item, { viewerId: 'leader', targetId: 'leader' }).kind, 'incoming');
    seat.end();
  }
  assert.doesNotMatch(seat.send('bonusQ').summary, /\d/);
  seat.end();
  assert.match(seat.send('bonusQ', { amount: 14 }).summary, /14点/);
  seat.end();
  assert.match(seat.send('tax_leader', { amount: 1, viewerId: 'p', targetId: 'p' }).summary, /1点/);
});

test('bursts coalesce without mixing roles, personal effects go first and hidden pages stop drawing', () => {
  const seat = mount();
  seat.send('shield', { phase: 'block', actorName: 'A' });
  seat.send('shield', { phase: 'block', actorName: 'B' });
  assert.match(seat.label, /×2/);
  assert.doesNotMatch(seat.label, /[AB]/);
  seat.send('snipe', { viewerId: 'player', targetId: 'other' });
  seat.send('snipe', { viewerId: 'player', targetId: 'player' });
  seat.end();
  assert.equal(seat.view, 'incoming');
  assert.ok(seat.hasFrames);
  seat.reduce();
  assert.equal(seat.hasFrames, false);
  seat.end();
  assert.equal(seat.view, 'outgoing');
  assert.equal(seat.hasFrames, false);
  seat.hide();
  seat.send('mirror');
  assert.equal(seat.root.hidden, true);
  assert.equal(seat.view, undefined);
});
