'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const art = require('../public/avatar-art');

test('avatar codes retain leading zeros and reject malformed or out-of-range choices', () => {
  assert.ok(art.valid('0000'));
  assert.ok(art.valid('9577'));
  for (const code of [0, 1234, 9577, true, null, undefined, {}, ['0000'], new String('0000'),
    '', '000', '00000', '0000\n', ' 0000', '0000 ', '000０', '0600', '0080', '0008',
    '0"><', '<svg', 'f231', '0000<script>']) {
    assert.equal(art.valid(code), false);
    assert.equal(art.svg(code), '');
  }
});

test('all 3,840 combinations produce unique, standalone badges safe to repeat in a roster', () => {
  const { faces, expressions, extras, colors, svg } = art;
  assert.deepEqual([faces.length, expressions.length, extras.length, colors.length], [10,6,8,8]);
  assert.equal(faces[0], 'ひよこ');
  assert.equal(extras[0], 'なし');
  for (const list of [faces, expressions, extras, colors.map(c => c.name)]) {
    assert.equal(new Set(list).size, list.length);
    for (const label of list) assert.match(label, /[ぁ-んァ-ヶ一-龯]/u);
  }
  for (const color of colors) assert.match(color.hex, /^#[0-9a-f]{6}$/i);

  const all = new Set();
  for (const f of faces.keys()) for (const e of expressions.keys()) {
    for (const x of extras.keys()) for (const c of colors.keys()) {
      const code = '' + f + e + x + c;
      const badge = svg(code);
      assert.match(badge, /^<svg class="quiz-avatar" viewBox="0 0 100 100" aria-hidden="true"/);
      assert.ok(badge.includes('xmlns="http://www.w3.org/2000/svg"'));
      assert.ok(badge.includes(colors[c].hex));
      assert.ok(badge.endsWith('</svg>'));
      assert.doesNotMatch(badge, /\b(?:id|href|style|on\w+)=|url\(|var\(|NaN|undefined|<script|<animate/i);
      all.add(badge);
    }
  }
  assert.equal(all.size, 3840);
});
