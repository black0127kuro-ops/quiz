/* Question formats shared by the editor, saved sets and the quiz server. */
(() => {
  'use strict';

  const labels = Object.freeze({ oral: '口頭', choice: '選択式', text: '文字入力', boolean: '○×', point: '箇所指摘' });
  const MAX_IMAGE_LENGTH = 180000;
  const coordinate = n => Number.isFinite(n) && n >= 0 && n <= 1;
  const radiusInRange = n => Number.isFinite(n) && n >= .02 && n <= .30;
  const secondsInRange = n => Number.isInteger(n) && n >= 10 && n <= 120;
  const shortText = (s, size) => typeof s === 'string' ? s.slice(0, size) : '';
  const hasType = type => typeof type === 'string' && Object.prototype.hasOwnProperty.call(labels, type);
  const strings = (values, count) => Array.isArray(values) ? values.slice(0, count).map(s => shortText(s, 120)) : [];

  function usableImage(src) {
    if (typeof src !== 'string' || src.length > MAX_IMAGE_LENGTH) return false;
    if (!/^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/|webp;base64,UklGR)/.test(src)) return false;
    const data = src.slice(src.indexOf(',') + 1);
    return data.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(data);
  }

  function regions(f) {
    return Array.isArray(f.targets) ? f.targets : [{ x: f.x, y: f.y, radius: f.radius }];
  }
  function cleanRegion(r) {
    return { x: coordinate(r?.x) ? r.x : null, y: coordinate(r?.y) ? r.y : null,
      radius: radiusInRange(r?.radius) ? r.radius : .10 };
  }

  // All positions remain relative to the full image, including when zoomed.
  const fullImage = Object.freeze({ left: 0, top: 0, right: 1, bottom: 1 });
  function validArea(a) {
    return !!a && [a.left, a.top, a.right, a.bottom].every(coordinate) &&
      a.left < a.right && a.top < a.bottom;
  }
  function answerArea(f) {
    if (validArea(f?.answerArea)) {
      const { left, top, right, bottom } = f.answerArea;
      return { left, top, right, bottom };
    }
    // The original downloadable harbor puzzle did not store a panel boundary.
    // Match its embedded artwork, never infer a restriction from the question text.
    if (typeof f?.image === 'string' && f.image.length === 51203 &&
        f.image.endsWith('ZfMwYaEkBJGVvKnSegVS/LrxWsVc6CPSQAAAAAAAAAA=')) {
      return { left: 444 / 872, top: 0, right: 1, bottom: 1 };
    }
    return fullImage;
  }
  function inAnswerArea(f, point) {
    if (!coordinate(point?.x) || !coordinate(point?.y)) return false;
    const a = answerArea(f);
    return point.x >= a.left && point.x <= a.right && point.y >= a.top && point.y <= a.bottom;
  }

  function areaFields(f) {
    const area = answerArea(f);
    return area === fullImage ? {} : { answerArea: area };
  }

  // A draft may have empty choices, an unset target or no selected answer.
  function normalizeFormat(raw) {
    switch (raw?.type) {
      case 'choice':
        return { type: 'choice', options: strings(raw.options, 6), correctIndex: Number.isInteger(raw.correctIndex) ? raw.correctIndex : null };
      case 'text':
        return { type: 'text', aliases: strings(raw.aliases, 12) };
      case 'boolean':
        return { type: 'boolean', correct: typeof raw.correct === 'boolean' ? raw.correct : null };
      case 'point': {
        const targets = regions(raw).slice(0, 8).map(cleanRegion);
        return { type: 'point', image: usableImage(raw.image) ? raw.image : '', alt: shortText(raw.alt, 200),
          ...areaFields(raw),
          ...(targets[0] || cleanRegion(null)), ...(Array.isArray(raw.targets) ? { targets } : {}),
          ...(raw.rule ? { rule: raw.rule === 'all' ? 'all' : 'any' } : {}),
          ...(secondsInRange(raw.seconds) ? { seconds: raw.seconds } : {}) };
      }
      default:
        return { type: 'oral' };
    }
  }

  function folded(value) {
    return value.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ')
      .replace(/[ァ-ヶ]/gu, c => String.fromCharCode(c.charCodeAt(0) - 96));
  }

  function draftError(f) {
    if (f == null) return '';
    if (!hasType(f.type)) return '回答形式を確認してください。';
    if (f.type === 'choice' || f.type === 'text') {
      const choice = f.type === 'choice';
      const values = choice ? f.options : f.aliases;
      if (values != null && (!Array.isArray(values) || values.length > (choice ? 6 : 12) ||
        values.some(s => typeof s !== 'string' || s.length > 120))) {
        return choice ? '選択肢は6個まで、各120文字以内で入力してください。' : '別の正解は12個まで、各120文字以内で入力してください。';
      }
      if (choice && f.correctIndex != null && (!Number.isInteger(f.correctIndex) || f.correctIndex < 0 || f.correctIndex >= (values?.length || 0))) return '正解にする選択肢を選び直してください。';
    }
    if (f.type === 'boolean' && f.correct != null && typeof f.correct !== 'boolean') return '正解は○または×を選んでください。';
    if (f.type === 'point') {
      if (f.answerArea != null && !validArea(f.answerArea)) return '画像の回答範囲を確認してください。';
      if (f.image != null && f.image !== '' && !usableImage(f.image)) return '箇所指摘の画像を読み込めません。画像を選び直してください。';
      if (f.alt != null && (typeof f.alt !== 'string' || f.alt.length > 200)) return '画像の説明は200文字以内で入力してください。';
      if (f.rule != null && f.rule !== 'any' && f.rule !== 'all') return '正解条件を選び直してください。';
      if (f.seconds != null && !secondsInRange(f.seconds)) return '回答時間は10〜120秒の整数で指定してください。';
      if (f.targets != null && (!Array.isArray(f.targets) || f.targets.length > 8)) return '正解箇所は8つまで登録できます。';
      if (regions(f).some(r => !r || typeof r !== 'object' || (r.x != null && !coordinate(r.x)) ||
          (r.y != null && !coordinate(r.y)) || (r.radius != null && !radiusInRange(r.radius)))) return '画像の正解位置と範囲を確認してください。';
    }
    return '';
  }

  function validateFormat(q) {
    const f = q?.format;
    const problem = draftError(f);
    if (problem || !f) return problem;
    switch (f.type) {
      case 'choice': {
        const choices = (f.options || []).map(folded);
        if (choices.length < 2 || choices.includes('')) return '空欄を埋めて、2つ以上の選択肢を用意してください。';
        if (new Set(choices).size !== choices.length) return 'それぞれ異なる選択肢を入力してください。';
        return Number.isInteger(f.correctIndex) ? '' : '正解の選択肢を指定してください。';
      }
      case 'text': return q.answer?.trim() ? '' : '文字入力の正解を入力してください。';
      case 'boolean': return typeof f.correct === 'boolean' ? '' : '○と×のどちらが正解か選んでください。';
      case 'point': {
        if (!f.image) return '箇所指摘に使う画像を選んでください。';
        const targets = regions(f);
        if (!targets.length || targets.some(r => !coordinate(r.x) || !coordinate(r.y) || !radiusInRange(r.radius))) return '画像の上ですべての正解位置を指定してください。';
        if (targets.some(r => !inAnswerArea(f, r))) return '正解の中心を回答用の画像の中に置いてください。';
        if (new Set(targets.map(r => r.x + ',' + r.y)).size !== targets.length) return '正解箇所の中心が重なっています。画像の上で位置を分けてください。';
        return '';
      }
      default: return '';
    }
  }

  function setSizeError(questions) {
    let images = 0;
    for (const q of questions) {
      if (q?.format?.type === 'point' && typeof q.format.image === 'string') images += q.format.image.length;
    }
    if (images > 1300000) return 'セット内の画像が多すぎます。画像を小さくするか、セットを分けてください。';
    if (new TextEncoder().encode(JSON.stringify(questions)).length > 1900000) return '問題セットが大きすぎます。セットを分けてください。';
    return '';
  }

  function publicFormat(q) {
    const f = q?.format;
    if (f?.type === 'choice') return { type: 'choice', options: f.options.map(v => v.trim()) };
    if (f?.type === 'point') return { type: 'point', image: f.image, alt: f.alt,
      ...areaFields(f), requiredCount: f.rule === 'all' ? regions(f).length : 1 };
    return { type: f?.type || 'oral' };
  }

  function solution(q) {
    const f = q?.format;
    if (f?.type === 'choice') return { answer: f.options?.[f.correctIndex]?.trim() || '' };
    if (f?.type === 'boolean') return { answer: f.correct === true ? '○' : f.correct === false ? '×' : '' };
    if (f?.type === 'point') {
      const points = regions(f).filter(r => coordinate(r?.x) && coordinate(r?.y)).map(cleanRegion);
      if (points.length) return { answer: q.answer || '画像に示した範囲', point: points[0], points };
    }
    return { answer: q?.answer || '' };
  }

  function gradePoints(f, value) {
    const targets = regions(f);
    const clicks = Array.isArray(value?.points) ? value.points : [value];
    const all = f.rule === 'all';
    if (clicks.length !== (all ? targets.length : 1) || clicks.some(p => !inAnswerArea(f, p))) return null;
    const inside = (p, r) => Math.hypot(p.x - r.x, p.y - r.y) <= r.radius + Number.EPSILON;
    if (!all) return targets.some(r => inside(clicks[0], r));
    if (new Set(clicks.map(p => p.x + ',' + p.y)).size !== clicks.length) return false;
    // Overlapping regions can match several clicks. Find a distinct click for each region.
    const owner = targets.map(() => -1);
    function match(clickIndex, visited) {
      for (let i = 0; i < targets.length; i++) {
        if (visited.has(i) || !inside(clicks[clickIndex], targets[i])) continue;
        visited.add(i);
        if (owner[i] === -1 || match(owner[i], visited)) {
          owner[i] = clickIndex;
          return true;
        }
      }
      return false;
    }
    return clicks.every((p, i) => match(i, new Set()));
  }

  // null is an unusable submission. A valid but incorrect submission consumes the turn.
  function grade(q, value) {
    const f = q?.format;
    switch (f?.type) {
      case 'choice': return Number.isInteger(value) && value >= 0 && value < f.options.length ? value === f.correctIndex : null;
      case 'boolean': return typeof value === 'boolean' ? value === f.correct : null;
      case 'text': {
        if (typeof value !== 'string' || value.length > 500) return null;
        const actual = folded(value);
        if (!actual) return null;
        return [q.answer, ...(f.aliases || [])].some(s => folded(s) === actual);
      }
      case 'point': return gradePoints(f, value);
      default: return null;
    }
  }

  const api = { labels, MAX_IMAGE_LENGTH, normalizeFormat, draftError, validateFormat, setSizeError, publicFormat,
    answerArea, inAnswerArea, solution, grade };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.QuizAnswerFormats = api;
})();
