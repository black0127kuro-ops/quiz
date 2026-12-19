const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const formats = require('../public/answer-formats');
const example = require('../public/examples/answer-formats.json');

test('all example questions are playable, with only the public prompt shown before grading', () => {
  assert.equal(formats.setSizeError(example.questions), '');
  for (const q of example.questions) assert.equal(formats.validateFormat(q), '');
  const [oral, choice, text, binary, point] = example.questions;
  const guideImage = fs.readFileSync(require.resolve('../public/examples/harbor.webp'));
  assert.equal(point.format.image, 'data:image/webp;base64,' + guideImage.toString('base64'));
  assert.equal(formats.grade(oral, '180'), null);
  assert.deepEqual(formats.publicFormat(choice), { type: 'choice', options: ['1/4', '1/2', '1/3'] });
  assert.equal(formats.solution(choice).answer, '1/2');
  assert.equal(formats.grade(choice, 1), true);
  assert.equal(formats.grade(choice, 0), false);
  assert.equal(formats.grade(choice, '1'), null);
  assert.deepEqual(formats.publicFormat(text), { type: 'text' });
  for (const value of ['夏', 'なつ', ' ﾅﾂ ']) assert.equal(formats.grade(text, value), true);
  assert.equal(formats.grade(text, '冬'), false);
  assert.equal(formats.grade(text, '  '), null);
  assert.equal(formats.grade({ answer: 'Open AI', format: { type: 'text' } }, 'ＯＰＥＮ　ai'), true);
  assert.deepEqual(formats.publicFormat(binary), { type: 'boolean' });
  assert.equal(formats.grade(binary, true), true);
  assert.equal(formats.grade(binary, false), false);
  assert.equal(formats.grade(binary, '○'), null);
  assert.deepEqual(Object.keys(formats.publicFormat(point)).sort(), ['alt','answerArea','image','requiredCount','type']);
  assert.deepEqual(formats.publicFormat(point).answerArea, { left: 444/872, top: 0, right: 1, bottom: 1 });
  assert.equal(formats.publicFormat(point).requiredCount, 3);
  const targets = point.format.targets;
  assert.deepEqual(formats.solution(point).points, targets);
  assert.equal(formats.grade(point, { points: targets.slice().reverse() }), true);
  assert.equal(formats.grade(point, { points: [targets[1], targets[1], targets[2]] }), false);
  assert.equal(formats.grade(point, { points: targets.slice(0, 2) }), null);
  const any = { format: { ...point.format, rule: 'any' } };
  assert.equal(formats.grade(any, targets[2]), true);
  assert.equal(formats.grade(any, { x: 0, y: 0 }), null);
  assert.equal(formats.grade(any, { x: .95, y: 0 }), false);
  assert.equal(formats.grade(any, { x: .8, y: 1.1 }), null);
});

test('a comparison only accepts its answer panel, including older copies of the harbor sample', () => {
  const { answerArea, ...old } = example.questions.at(-1).format;
  assert.deepEqual(formats.normalizeFormat(old).answerArea, answerArea);
  for (const x of [.15, .49, .5, 443/872]) {
    assert.equal(formats.inAnswerArea(old, { x, y: .3 }), false);
    assert.equal(formats.grade({format:old}, {points:[...old.targets.slice(0,2),{x,y:.3}]}), null);
  }
  const rect = { left:.6, top:.25, right:.9, bottom:.8 };
  const f = {type:'point', image:old.image, answerArea:rect, x:.61, y:.26, radius:.12};
  assert.equal(formats.grade({format:f},{x:.59,y:.26}),null);
  assert.equal(formats.grade({format:f},{x:.61,y:.22}),null);
  assert.equal(formats.grade({format:f},{x:.6,y:.25}),true);
  assert.ok(formats.validateFormat({format:{...f,x:.59}}));
  assert.ok(formats.draftError({...f,answerArea:{...rect,top:.82}}));
  assert.ok(formats.draftError({...f,answerArea:{...rect,right:1.1}}));
  const ordinary = {type:'point',x:.1,y:.2,radius:.04};
  assert.equal(formats.grade({format:ordinary},{x:.1,y:.2}),true);
  assert.equal(formats.grade({format:ordinary},{x:.8,y:.5}),false);
});

test('overlapping spot regions match distinct taps regardless of submission order', () => {
  const format = {type: 'point', rule: 'all', targets: [
    { x: .50, y: .50, radius: .11 }, { x: .58, y: .50, radius: .06 }
  ]};
  const shared = { x: .55, y: .50 }, onlyFirst = { x: .42, y: .50 };
  assert.equal(formats.grade({format}, {points: [shared, onlyFirst]}), true);
  assert.equal(formats.grade({format}, {points: [onlyFirst, shared]}), true);
  assert.equal(formats.grade({format}, {points: [shared, shared]}), false);
});

test('the local library preserves drafts and all five answer types through an export and import', () => {
  const db = new Map();
  const window = { QuizAnswerFormats: formats };
  const localStorage = { getItem: k => db.get(k) ?? null, setItem: (k,v) => db.set(k,v) };
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/quiz-sets-store'), 'utf8'), { localStorage, window });
  const store = window.QuizSetsStore;
  const saved = store.save(example.name, store.validateImport(example.questions));
  const exported = store.exportJson(saved.id);
  assert.deepEqual(JSON.parse(JSON.stringify(exported)), example);
  const draft = { text: '準備中', format: { type: 'boolean', correct: null } };
  const reopened = store.validateImport([draft])[0];
  assert.equal(reopened.format.type, 'boolean');
  assert.ok(formats.validateFormat(reopened));
  assert.throws(() => store.validateImport([{ text: '旧形式', format: {type: 'other'} }]));
  const falseQuestion = {text: '○×', format: { type: 'boolean', correct: false }};
  assert.equal(store.validateImport([falseQuestion])[0].format.correct, false);
  assert.ok(formats.validateFormat({format: { type: 'choice', options: ['Ａ','a'], correctIndex: 0 }}));
  assert.ok(formats.validateFormat({format: { type: 'point', image: 'https://example.org/map.jpg' }}));
});
