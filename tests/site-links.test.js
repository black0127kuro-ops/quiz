'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Script } = require('node:vm');
const { startRoomServer } = require('./room-helper');

const root = path.resolve(__dirname, '../public');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const pages = ['index', 'host', 'player', 'audience', 'guide', 'showcase', 'terms'];
const route = name => name === 'index' ? '/' : name === 'showcase' ? '/showcase.html' : '/' + name;
const markup = new Map(pages.map(name => [name, read(name + '.html')]));

function listFiles(dir = '') {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(entry => {
    const name = path.posix.join(dir, entry.name);
    return entry.isDirectory() ? listFiles(name) : entry.isFile() ? [name] : [];
  });
}

// The site uses quoted attributes. Read opening tags, ignoring comments and
// avoiding accidental matches on e.g. data-id or the contents of an alt string.
function tags(html) {
  const nodes = [];
  for (const [tag] of html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<[a-z][\w:-]*(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
    const attrs = {};
    for (const [, key, , value] of tag.matchAll(/\s([\w:-]+)\s*=\s*(["'])(.*?)\2/gs)) attrs[key] = value;
    nodes.push(attrs);
  }
  return nodes;
}

const nodes = new Map([...markup].map(([name, html]) => [name, tags(html)]));
const references = [];
for (const [name, elements] of nodes) {
  for (const attrs of elements) {
    for (const key of ['href', 'src', 'poster', 'action']) {
      if (attrs[key]) references.push([route(name), attrs[key].replaceAll('&amp;', '&')]);
    }
    if (attrs['data-example']) references.push([route(name), '/walkthrough/' + attrs['data-example'] + '.webp']);
  }
}

test('page landmarks, form labels, and accessible controls point to unique elements', () => {
  for (const [name, elements] of nodes) {
    const ids = new Set();
    for (const { id } of elements) {
      if (!id) continue;
      assert.ok(!ids.has(id), name + ' has duplicate #' + id);
      ids.add(id);
    }
    for (const attrs of elements) {
      for (const key of ['for', 'aria-labelledby', 'aria-describedby', 'aria-controls']) {
        if (!attrs[key]) continue;
        for (const id of attrs[key].split(/\s+/)) assert.ok(ids.has(id), name + ': ' + key + ' points to missing #' + id);
      }
    }
  }
});

function resources(file, text) {
  if (file.endsWith('.css')) {
    return [...text.matchAll(/(?:url\(\s*|@import\s+)["']?([^"'\s)]+)/gi)]
      .map(match => match[1]).filter(value => !value.startsWith('#'));
  }
  if (!/\.m?js$/.test(file)) return [];
  // Absolute navigation URLs and lazy fetch/import targets, including modules
  // whose filenames are never present in the initial HTML.
  const result = [...text.matchAll(/["'](\/(?!\/)[\w./?=#&%-]*)["']/g)]
    .map(match => match[1]).filter(value => value === '/' || !value.endsWith('/'));
  for (const [, spec] of text.matchAll(/(?:import\s*\(?|from)\s*["'](\.\.?\/[^"']+)["']/g)) result.push(spec);
  if (file === 'sound.js') {
    for (const [, key] of text.matchAll(/["'](\d\d-[a-z]+)["']/g)) result.push('/se/' + key + '.wav');
  }
  if (file === 'showcase.js') {
    const keys = [...text.matchAll(/\bkey:\s*["']([a-z]+)["'],\s*label:/g)];
    assert.ok(keys.length, 'the sound preview should expose scenes');
    keys.forEach(([, key], i) => result.push('/se/' + String(i + 1).padStart(2, '0') + '-' + key + '.wav'));
  }
  return result;
}

const mime = {
  '.html': /^text\/html$/, '.css': /^text\/css$/, '.svg': /^image\/svg\+xml$/, '.webp': /^image\/webp$/,
  '.js': /^(application|text)\/javascript$/, '.mjs': /^(application|text)\/javascript$/,
  '.wav': /^audio\/(x-)?wav$/, '.json': /^application\/json$/, '.txt': /^text\/plain$/
};

test('retired artwork stays out of the web bundle and QR attribution is available', async t => {
  const connect = await startRoomServer(t);
  const { origin } = new URL((await connect()).io.uri);
  const retired = ['favicon.ico', ...['skull', 'kasai-panel', 'kasai-button', 'sos'].map(id => 'buzzer-skins/' + id + '.png')];
  for (const name of retired) {
    assert.equal(fs.existsSync(path.join(root, name)), false, name);
    const response = await fetch(origin + '/' + name, { redirect: 'error' });
    assert.equal(response.status, 404, name);
    await response.arrayBuffer();
  }
  const notices = read('third-party-notices.txt');
  for (const credit of ['Project Nayuki', 'Anthony Fu', 'Permission is hereby granted']) {
    assert.ok(read('vendor/uqr.mjs').includes(credit));
    assert.ok(notices.slice(notices.indexOf('uqr 0.1.3')).includes(credit));
  }
});

test('classroom assets stay readable with compression on, off, and on partial requests', async t => {
  const connect = await startRoomServer(t);
  const { origin } = new URL((await connect()).io.uri);
  const script = Buffer.from(read('player.js'));
  const get = headers => fetch(origin + '/player.js?v=test', { headers });
  const zipped = await get({ 'accept-encoding': 'gzip' });
  assert.match(zipped.headers.get('vary'), /accept-encoding/i);
  assert.equal(zipped.headers.get('content-encoding'), 'gzip');
  assert.ok(Number(zipped.headers.get('content-length')) < script.length / 2);
  assert.deepEqual(Buffer.from(await zipped.arrayBuffer()), script);
  const plain = await get({ 'accept-encoding': 'gzip;q=0, identity' });
  assert.equal(plain.headers.get('content-encoding'), null);
  assert.deepEqual(Buffer.from(await plain.arrayBuffer()), script);
  const part = await get({ range: 'bytes=0-15' });
  assert.equal(part.status, 206);
  assert.deepEqual(Buffer.from(await part.arrayBuffer()), script.subarray(0,16));
});

test('local server delivers all linked pages, anchors, styles, scripts, images, and sounds', { timeout: 20000 }, async t => {
  const connect = await startRoomServer(t);
  const { origin } = new URL((await connect()).io.uri);
  const routes = new Map(pages.map(name => [route(name), name + '.html']));
  const disk = new Set(listFiles());
  const pending = [...references];
  for (const name of pages) pending.push(['/', route(name)], ['/', '/' + name + '.html']);
  const seen = new Set();
  const reached = new Set();
  // New resources discovered in CSS and JS are appended to the same queue.
  for (const [source, ref] of pending) {
    const url = new URL(ref, origin + source);
    if (url.origin !== origin) continue;
    const file = routes.get(url.pathname) || decodeURIComponent(url.pathname.slice(1));
    const context = source + ' → ' + ref;
    if (url.hash) {
      const page = file.replace(/\.html$/, '');
      const id = decodeURIComponent(url.hash.slice(1));
      const ids = nodes.get(page)?.map(attrs => attrs.id);
      if (page === 'index' && id === 'host' && !ids.includes(id)) {
        // The home page treats #host as an instruction to open its details.
        assert.ok(ids.includes('host-entry'), context);
        assert.match(read('home.js'), /location\.hash\s*===\s*['"]#host['"].*host-entry.*open\s*=\s*true/, context);
      } else assert.ok(ids?.includes(id), context + ' is missing its anchor');
    }
    const request = url.pathname + url.search;
    if (seen.has(request)) continue;
    seen.add(request);
    const response = await fetch(origin + request, { redirect: 'error' });
    assert.equal(response.status, 200, context);
    const ext = path.extname(file);
    if (mime[ext]) assert.match(response.headers.get('content-type')?.split(';')[0] || '', mime[ext], context);
    const data = Buffer.from(await response.arrayBuffer());
    assert.ok(data.length, context + ' is empty');
    if (url.pathname === '/socket.io/socket.io.js') continue; // served by Socket.IO, not public/
    // Windows may serve a different case than the production server accepts.
    assert.ok(disk.has(file), context + ' has no exact filename match');
    reached.add(file);
    if (request === '/examples/answer-formats.json?practice=1') {
      const point = JSON.parse(read(file)).questions.find(q => q.format?.type === 'point');
      point.format.image = '';
      assert.deepEqual(JSON.parse(data.toString()), { questions: [point] });
      assert.ok(data.length < 2048);
    } else {
      assert.ok(data.equals(fs.readFileSync(path.join(root, file))), context + ' served a different file');
    }
    if (ext === '.wav' || ext === '.webp') {
      assert.equal(data.toString('ascii', 0, 4), 'RIFF', context);
      assert.equal(data.toString('ascii', 8, 12), ext === '.wav' ? 'WAVE' : 'WEBP', context);
    }
    if (ext === '.js') new Script(data.toString(), { filename: file });
    if (ext === '.json') JSON.parse(data.toString());
    if (['.js', '.mjs', '.css'].includes(ext)) {
      for (const target of resources(file, data.toString())) pending.push([url.pathname, target]);
    }
  }
  const paths = new Set([...seen].map(request => request.split('?')[0]));
  t.diagnostic(seen.size + ' local URLs checked, ' + reached.size + ' distinct public files served');
  for (const target of ['/socket.io/socket.io.js', '/vendor/uqr.mjs', '/guide-effects.mjs', '/examples/harbor.webp',
    '/examples/answer-formats.json', '/walkthrough/answer.webp', '/se/01-opening.wav', '/se/09-winner.wav']) {
    assert.ok(paths.has(target), target + ' was not reached through the site');
  }
});
