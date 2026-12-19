'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const lockup = require('../tools/brand');
const { name, quiz, hayaoshia } = require('../public/lettering');
const read = file => fs.readFileSync(path.join(__dirname, '../public', file), 'utf8').replace(/\r/g, '');

test('both logo variants use the same lettering as the live opener', () => {
  assert.equal(name, 'クイズハヤオシア');
  assert.equal(quiz.length, 3);
  assert.equal(hayaoshia.length, 5);
  for (const dark of [false, true]) {
    const logo = read(dark ? 'hayaoshia-light.svg' : 'hayaoshia.svg');
    assert.equal(logo, lockup(dark), 'Regenerate the logos with node tools/brand.js');
    for (const d of [...quiz, ...hayaoshia]) assert.ok(logo.includes(d));
  }
});

test('the seven pages identify the site and load the stage assets in order', () => {
  for (const page of ['index', 'host', 'player', 'audience', 'showcase', 'guide', 'terms']) {
    const html = read(page + '.html');
    assert.ok(html.match(/<title>(.*?)<\/title>/)[1].includes(name), page);
    const logo = page === 'audience' ? 'hayaoshia-light.svg' : 'hayaoshia.svg';
    const img = html.match(/<img class="brand-type"[^>]+>/)[0];
    assert.ok(img.includes('src="/' + logo + '"') && img.includes('alt="' + name + '"'), page);
    if (['host', 'player', 'audience', 'showcase'].includes(page)) {
      const paths = [...html.matchAll(/<script[^>]+src="\/([^"?]+)/g)].map(m => m[1]);
      const art = paths.indexOf('show-art.js');
      assert.ok(paths.includes('lettering.js') && paths.indexOf('lettering.js') < art, page);
      assert.ok(art < paths.indexOf(page === 'showcase' ? 'showcase.js' : 'show.js'), page);
    }
  }
});
