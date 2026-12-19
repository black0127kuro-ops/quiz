/* eslint-disable no-undef */
/**
 * 問題セットの保存先はこのブラウザの localStorage。出題リストに読み込んだ問題は部屋内で同期します。
 */
(function (global) {
  const STORAGE_KEY = 'quizHpSets_v1';
  const MAX_SETS = 50;
  const MAX_QUESTIONS_PER_SET = 200;
  const formats = global.QuizAnswerFormats;

  function loadAll(forWrite = false) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) return { sets: [] };
      const data = JSON.parse(raw);
      if (data && Array.isArray(data.sets)) return data;
    } catch { /* A blocked or invalid store must not be overwritten. */ }
    if (forWrite) throw new Error('既存の保存データを読み取れません。ブラウザの保存設定を確認してください。');
    return { sets: [] };
  }

  function saveAll(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      throw new Error('このブラウザに保存できませんでした。空き容量と保存の許可を確認してください。');
    }
  }

  function normalizeQuestion(q) {
    const ptsRaw = Number(q && q.points);
    return {
      id: (q && typeof q.id === 'string' && q.id) ? q.id : ('q' + Math.random().toString(36).slice(2, 10)),
      text: String((q && q.text) || '').slice(0, 2000),
      answer: String((q && q.answer) || '').slice(0, 500),
      format: formats.normalizeFormat(q?.format),
      explanation: String((q && q.explanation) || '').slice(0, 2000),
      points: Number.isFinite(ptsRaw) ? Math.max(-99, Math.min(999, Math.round(ptsRaw))) : 1
    };
  }

  function normalizeQuestions(arr) {
    const ids = new Set();
    return (arr || []).slice(0, MAX_QUESTIONS_PER_SET).map(raw => {
      const question = normalizeQuestion(raw);
      question.id = question.id.slice(0, 32);
      while (ids.has(question.id)) question.id = newId();
      ids.add(question.id);
      return question;
    });
  }

  function validateImport(questions) {
    if (!Array.isArray(questions) || !questions.length || questions.length > MAX_QUESTIONS_PER_SET) {
      throw new Error('1〜200問の問題が入ったセットを選んでください。');
    }
    questions.forEach((q, i) => {
      if (!q || typeof q.text !== 'string' || q.text.length > 2000 ||
          (q.answer != null && (typeof q.answer !== 'string' || q.answer.length > 500)) ||
          (q.explanation != null && (typeof q.explanation !== 'string' || q.explanation.length > 2000)) ||
          (q.points != null && ((typeof q.points !== 'number' && (typeof q.points !== 'string' || !q.points.trim())) ||
            !Number.isInteger(Number(q.points)) || Number(q.points) < -99 || Number(q.points) > 999))) {
        throw new Error('第' + (i + 1) + '問の形式・長さ・配点を確認してください。');
      }
      const detail = formats.draftError(q.format);
      if (detail) throw new Error('第' + (i + 1) + '問　' + detail);
    });
    const problem = formats.setSizeError(questions);
    if (problem) throw new Error(problem);
    return normalizeQuestions(questions);
  }

  function newId() {
    return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }

  function list() {
    const data = loadAll();
    return data.sets.map(s => ({
      id: s.id,
      name: s.name,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      count: (s.questions || []).length
    }));
  }

  function get(id) {
    const data = loadAll();
    const s = data.sets.find(x => x.id === id);
    if (!s) return null;
    return {
      ...s,
      questions: normalizeQuestions(s.questions)
    };
  }

  function save(name, questions) {
    const data = loadAll(true);
    if (data.sets.length >= MAX_SETS) {
      throw new Error('保存できるのは50セットまでです。必要なセットを書き出し、空きを作ってください。');
    }
    if (!Array.isArray(questions) || questions.length > MAX_QUESTIONS_PER_SET) {
      throw new Error('1セットに保存できる問題は200問までです。');
    }
    const now = Date.now();
    const set = {
      id: newId(),
      name: String(name || '無題').slice(0, 80),
      createdAt: now,
      updatedAt: now,
      questions: normalizeQuestions(questions)
    };
    data.sets.unshift(set);
    saveAll(data);
    return set;
  }

  function update(id, patch) {
    const data = loadAll(true);
    const idx = data.sets.findIndex(x => x.id === id);
    if (idx < 0) return null;
    const cur = data.sets[idx];
    if (typeof patch.name === 'string') cur.name = patch.name.slice(0, 80);
    if (Array.isArray(patch.questions)) cur.questions = normalizeQuestions(patch.questions);
    cur.updatedAt = Date.now();
    data.sets[idx] = cur;
    saveAll(data);
    return cur;
  }

  function remove(id) {
    const data = loadAll(true);
    const before = data.sets.length;
    data.sets = data.sets.filter(s => s.id !== id);
    saveAll(data);
    return before - data.sets.length;
  }

  function exportJson(id) {
    const s = get(id);
    if (!s) return null;
    return {
      name: s.name,
      questions: s.questions.map(({ text, answer, explanation, points, format }) =>
        ({ text, answer, explanation, points, ...(format.type === 'oral' ? {} : { format }) }))
    };
  }

  function importSet(name, questions) {
    return save(name, questions);
  }

  global.QuizSetsStore = {
    list,
    get,
    save,
    update,
    remove,
    exportJson,
    importSet,
    validateImport,
    normalizeQuestions
  };
})(typeof window !== 'undefined' ? window : global);
