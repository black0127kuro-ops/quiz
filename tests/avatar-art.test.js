'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const art = require('../public/avatar-art');

test('avatar codes retain leading zeros and reject malformed or out-of-range choices', () => {
  for (const code of ['0000', '9577', '000000', '957700', '060000', '008000', '000800', 'n9fb75']) {
    assert.equal(art.valid(code), true, code);
  }
  for (const code of [0, 1234, 9577, true, null, undefined, {}, ['0000'], new String('0000'),
    '', '000', '00000', '0000\n', ' 0000', '0000 ', '000０', '0600', '0080', '0008',
    '0"><', '<svg', 'f231', '0000<script>', 123456, ['000000'], new String('000000'),
    '0000000', '00000０', '000000\n', ' 000000', 'n9fb75 ', 'N9fb75', 'n9Fb75', 'n9fB75',
    'o00000', '0a0000', '00g000', '000c00', '000080', '000006', '0/0000', '#00000']) {
    assert.equal(art.valid(code), false);
    assert.equal(art.svg(code), '');
  }
});

test('all six component menus have distinct Japanese labels and valid swatches', () => {
  const { faces, expressions, extras, colors, coats, patterns } = art;
  assert.deepEqual([faces.length, expressions.length, extras.length, colors.length, coats.length, patterns.length], [24,10,16,12,8,6]);
  assert.equal(faces[0], 'ひよこ');
  assert.equal(extras[0], 'なし');
  for (const list of [faces, expressions, extras, colors.map(c => c.name), coats.map(c => c.name), patterns]) {
    assert.equal(new Set(list).size, list.length);
    for (const label of list) assert.match(label, /[ぁ-んァ-ヶ一-龯]/u);
  }
  for (const color of [...colors, ...coats]) assert.match(color.hex, /^#[0-9a-f]{6}$/i);
});

function badgeFor(code) {
  assert.equal(art.valid(code), true, code);
  const badge = art.svg(code);
  assert.match(badge, /^<svg class="quiz-avatar" viewBox="0 0 100 100" aria-hidden="true"/, code);
  assert.ok(badge.includes('xmlns="http://www.w3.org/2000/svg"'), code);
  assert.ok(badge.includes(art.colors[parseInt(code[3], 36)].hex), code);
  assert.ok(badge.endsWith('</svg>'), code);
  assert.doesNotMatch(badge, /\b(?:id|href|style|on\w+)=|url\(|var\(|NaN|undefined|<script|<animate/i, code);
  return badge;
}

test('all 3,840 legacy badges remain unique and match the default coat and pattern', () => {
  const all = new Set();
  for (let f = 0; f < 10; f++) for (let e = 0; e < 6; e++) {
    for (let x = 0; x < 8; x++) for (let c = 0; c < 8; c++) {
      const code = '' + f + e + x + c;
      const badge = badgeFor(code);
      assert.equal(art.svg(code + '00'), badge, code);
      all.add(badge);
    }
  }
  assert.equal(all.size, 3840);
});

test('each extended component changes the badge and every face works with every accessory', () => {
  const counts = [24, 10, 16, 12, 8, 6];
  const encode = indices => indices.map(n => n.toString(36)).join('');
  for (const [axis, count] of counts.entries()) {
    const badges = new Set();
    for (let choice = 0; choice < count; choice++) {
      const indices = [0, 0, 0, 0, 0, 0];
      indices[axis] = choice;
      badges.add(badgeFor(encode(indices)));
    }
    assert.equal(badges.size, count, 'component ' + axis);
  }
  // Rotate the remaining components to cover every option on every face with
  // just 384 mixed examples instead of the full Cartesian product.
  for (let face = 0; face < 24; face++) for (let extra = 0; extra < 16; extra++) {
    const n = face + extra;
    badgeFor(encode([face, n % 10, extra, n % 12, n % 8, n % 6]));
  }
  badgeFor('n9fb75');
});

test('the entry, host, player and projection pages load the same artwork without Node globals', () => {
  const read = name => fs.readFileSync(path.join(__dirname, '../public', name), 'utf8');
  for (const page of ['index', 'host', 'player', 'audience']) {
    const html = read(page + '.html');
    const files = [...html.matchAll(/<script\b[^>]*\bsrc="\/(avatar(?:-art|-details)?)\.js(?:\?[^"]*)?"/g)]
      .map(match => match[1] + '.js');
    const window = {};
    window.window = window;
    const browser = vm.createContext(window);
    const ui = files.indexOf('avatar.js');
    assert.ok(ui > 0, page);
    for (const file of files.slice(0, ui)) vm.runInContext(read(file), browser, { filename: file });
    for (const code of ['0000', '9577', '000000', 'n9fb75']) {
      assert.equal(window.QuizAvatarArt.svg(code), art.svg(code), page + ': ' + code);
    }
  }
});
