/**
 * 司会の端末のみで再生。保存済みのモードと音源は引き継ぐ。
 *
 *     - 'off'   : 無音
 *     - 'synth' : 内蔵音（専用に合成した WAV。未取得時や拍手はその場で合成）
 *     - 'local' : 主催者がローカルから読み込んだ音源ファイル
 *                 → IndexedDB にこのブラウザ内だけで保存される。
 *                   サーバには送信されない。
 *
 * 設計上の注意:
 *   - 利用条件を確認した音源のみ読み込むこと。
 *   - 参加者画面ではこのモジュールの play() は呼ばないこと（無音）。
 */
(function (global) {
  // ============== Web Audio (合成音用) =================================
  let ctx = null, effectsBus, music;
  let effectsLevel = .8;
  const routed = new WeakSet();
  const direct = new Set();
  function setEffects(level) {
    effectsLevel = level;
    if (effectsBus) effectsBus.gain.setTargetAtTime(level, ctx.currentTime, .012);
    for (const audio of direct) audio.volume = level;
    syncDucking();
  }
  function ensureCtx() {
    if (!ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      try { ctx = new Ctor(); } catch { return null; }
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -8;
      limiter.knee.value = 6;
      limiter.ratio.value = 9;
      limiter.attack.value = .003;
      limiter.release.value = .13;
      effectsBus = ctx.createGain();
      effectsBus.gain.value = effectsLevel;
      effectsBus.connect(limiter).connect(ctx.destination);
      ctx.addEventListener('statechange', () => {
        if (ctx.state === 'interrupted' || ctx.state === 'closed') stopAll();
      });
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function bell(output, { freq, start = 0, gain = 0.35, duration = 0.9 }) {
    const ac = output.context;
    const t0 = ac.currentTime + start;
    const partials = [
      { mul: 1.0, gain: 1.0,  decayAt: duration * 1.0 },
      { mul: 2.0, gain: 0.55, decayAt: duration * 0.7 },
      { mul: 3.0, gain: 0.25, decayAt: duration * 0.5 },
      { mul: 4.2, gain: 0.12, decayAt: duration * 0.35 }
    ];
    partials.forEach(p => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq * p.mul, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain * p.gain), t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + p.decayAt);
      o.connect(g).connect(output);
      o.start(t0);
      o.stop(t0 + p.decayAt + 0.05);
    });
    const a = ac.createOscillator();
    const ag = ac.createGain();
    a.type = 'triangle';
    a.frequency.setValueAtTime(freq * 4, t0);
    ag.gain.setValueAtTime(0.0001, t0);
    ag.gain.exponentialRampToValueAtTime(0.18 * gain, t0 + 0.003);
    ag.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
    a.connect(ag).connect(output);
    a.start(t0); a.stop(t0 + 0.08);
  }

  function hitBrass(output, { start, duration, basePitch, accent }) {
    const ac = output.context;
    const t0 = ac.currentTime + start;
    [1, 2, 3, 4].forEach((mul, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = i === 0 ? 'sawtooth' : (i === 1 ? 'sawtooth' : 'square');
      o.frequency.setValueAtTime(basePitch * mul, t0);
      o.frequency.exponentialRampToValueAtTime(basePitch * mul * 0.92, t0 + duration * 0.9);
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.setValueAtTime(2200, t0);
      lp.frequency.exponentialRampToValueAtTime(800, t0 + duration);
      lp.Q.value = 4;
      const baseGain = [0.32, 0.18, 0.10, 0.05][i] * accent;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(baseGain, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      o.connect(lp).connect(g).connect(output);
      o.start(t0); o.stop(t0 + duration + 0.05);
    });
    {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(basePitch * 0.5, t0);
      o.frequency.exponentialRampToValueAtTime(basePitch * 0.35, t0 + duration * 0.9);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.45 * accent, t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      o.connect(g).connect(output);
      o.start(t0); o.stop(t0 + duration + 0.05);
    }
    {
      const length = Math.floor(ac.sampleRate * 0.08);
      const buf = ac.createBuffer(1, length, ac.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const src = ac.createBufferSource(); src.buffer = buf;
      const filter = ac.createBiquadFilter(); filter.type = 'highpass'; filter.frequency.value = 4000;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.18 * accent, t0 + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.08);
      src.connect(filter).connect(g).connect(output);
      src.start(t0); src.stop(t0 + 0.10);
    }
  }

  const SYNTH = {
    opening(output) {
      [[587, 0], [740, .118], [880, .235], [988, .352], [1319, .52], [1175, .75]]
        .forEach(([freq, start]) => bell(output, { freq, start, gain: .22 }));
    },
    item(output) {
      [988, 1480, 1976].forEach((freq, i) => bell(output, { freq, start: i * 0.1, gain: 0.22 }));
    },
    deden(output) {
      hitBrass(output, { start: 0.00, duration: 0.20, basePitch: 110, accent: 0.7 });
      hitBrass(output, { start: 0.22, duration: 0.55, basePitch: 130.81, accent: 1.0 });
    },
    correct(output) {
      bell(output, { freq: 739.99, start: 0.00, gain: 0.45, duration: 0.32 });
      bell(output, { freq: 587.33, start: 0.22, gain: 0.45, duration: 0.42 });
      bell(output, { freq: 739.99, start: 0.55, gain: 0.45, duration: 0.32 });
      bell(output, { freq: 587.33, start: 0.78, gain: 0.55, duration: 1.20 });
    },
    wrong(output) {
      const ac = output.context;
      const t0 = ac.currentTime;
      const pulses = [
        { start: 0.00, duration: 0.10, gain: 0.30 },
        { start: 0.13, duration: 0.10, gain: 0.30 },
        { start: 0.27, duration: 0.55, gain: 0.34 }
      ];
      pulses.forEach(p => {
        const start = t0 + p.start;
        [-7, +7].forEach((cents, i) => {
          const o = ac.createOscillator();
          const g = ac.createGain();
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(110, start);
          o.detune.setValueAtTime(cents, start);
          const lp = ac.createBiquadFilter();
          lp.type = 'lowpass'; lp.frequency.value = 1100; lp.Q.value = 2;
          g.gain.setValueAtTime(0.0001, start);
          g.gain.exponentialRampToValueAtTime(p.gain * (i === 0 ? 1 : 0.7), start + 0.006);
          g.gain.setValueAtTime(p.gain * (i === 0 ? 1 : 0.7), start + p.duration - 0.06);
          g.gain.exponentialRampToValueAtTime(0.0001, start + p.duration);
          o.connect(lp).connect(g).connect(output);
          o.start(start); o.stop(start + p.duration + 0.03);
        });
        const sub = ac.createOscillator();
        const sg = ac.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(55, start);
        sg.gain.setValueAtTime(0.0001, start);
        sg.gain.exponentialRampToValueAtTime(p.gain * 0.6, start + 0.006);
        sg.gain.exponentialRampToValueAtTime(0.0001, start + p.duration);
        sub.connect(sg).connect(output);
        sub.start(start); sub.stop(start + p.duration + 0.03);
      });
    },
    buzz(output) {
      const ac = output.context;
      const t0 = ac.currentTime;
      bell(output, { freq: 1318.51, start: 0.00, gain: 0.55, duration: 0.18 });
      const length = Math.floor(ac.sampleRate * 0.012);
      const buf = ac.createBuffer(1, length, ac.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const src = ac.createBufferSource(); src.buffer = buf;
      const filter = ac.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = 3000; filter.Q.value = 0.8;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.30, t0 + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.012);
      src.connect(filter).connect(g).connect(output);
      src.start(t0); src.stop(t0 + 0.02);
    },
    /** 1 tick: 短い高音ビープ（時計刻み風） */
    countdown(output) {
      const ac = output.context;
      const t0 = ac.currentTime;
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(880, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.10);
      o.connect(g).connect(output);
      o.start(t0); o.stop(t0 + 0.12);
    },
    /** カウントダウン終了アラーム（長めのピー） */
    countdownEnd(output) {
      const ac = output.context;
      const t0 = ac.currentTime;
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(1760, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.28, t0 + 0.02);
      g.gain.setValueAtTime(0.16, t0 + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.52);
      o.connect(g).connect(output);
      o.start(t0); o.stop(t0 + 1.0);
      // 倍音
      const o2 = ac.createOscillator();
      const g2 = ac.createGain();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(880, t0);
      g2.gain.setValueAtTime(0.0001, t0);
      g2.gain.exponentialRampToValueAtTime(0.10, t0 + 0.02);
      g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.58);
      o2.connect(g2).connect(output);
      o2.start(t0); o2.stop(t0 + 1.0);
    },
    /** 結果発表「溜め」: スネアドラムロール風（短いノイズ連打） */
    resultsBuildup(output) {
      // 単発呼び出し: 1 ティックの「ダ！」
      const ac = output.context;
      const t0 = ac.currentTime;
      const length = Math.floor(ac.sampleRate * 0.04);
      const buf = ac.createBuffer(1, length, ac.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const src = ac.createBufferSource(); src.buffer = buf;
      const filter = ac.createBiquadFilter(); filter.type = 'bandpass';
      filter.frequency.value = 1500; filter.Q.value = 1.4;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.30, t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.04);
      src.connect(filter).connect(g).connect(output);
      src.start(t0); src.stop(t0 + 0.05);
    },
    /** 結果発表「発表」: ファンファーレ（ブラス上行） */
    resultsReveal(output) {
      const ac = output.context;
      const t0 = ac.currentTime;
      // C-E-G-C 上行 + 高音シンバル風ノイズ
      const notes = [
        { f: 261.63, s: 0.00, d: 0.18 },  // C4
        { f: 329.63, s: 0.15, d: 0.18 },  // E4
        { f: 392.00, s: 0.30, d: 0.18 },  // G4
        { f: 523.25, s: 0.45, d: 1.00 }   // C5（伸ばし）
      ];
      notes.forEach(n => {
        const start = t0 + n.s;
        // 鋸歯×2（ブラスらしい厚み）
        [1, 2].forEach((mul, i) => {
          const o = ac.createOscillator();
          const g = ac.createGain();
          o.type = i === 0 ? 'sawtooth' : 'square';
          o.frequency.setValueAtTime(n.f * mul, start);
          const lp = ac.createBiquadFilter();
          lp.type = 'lowpass'; lp.frequency.value = 3200; lp.Q.value = 2;
          const baseGain = i === 0 ? 0.30 : 0.10;
          g.gain.setValueAtTime(0.0001, start);
          g.gain.exponentialRampToValueAtTime(baseGain, start + 0.01);
          g.gain.setValueAtTime(baseGain, start + Math.max(0.01, n.d - 0.08));
          g.gain.exponentialRampToValueAtTime(0.0001, start + n.d);
          o.connect(lp).connect(g).connect(output);
          o.start(start); o.stop(start + n.d + 0.05);
        });
      });
      // 最後にシンバル
      const cymStart = t0 + 0.45;
      const cymLen = 0.6;
      const length = Math.floor(ac.sampleRate * cymLen);
      const buf = ac.createBuffer(1, length, ac.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const src = ac.createBufferSource(); src.buffer = buf;
      const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 5000;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, cymStart);
      g.gain.exponentialRampToValueAtTime(0.18, cymStart + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, cymStart + cymLen);
      src.connect(f).connect(g).connect(output);
      src.start(cymStart); src.stop(cymStart + cymLen);
    },
  };

  // Different rates, hand resonances and distances keep individual claps
  // distinct. Render the entire room once instead of scheduling timers.
  function applause(ac) {
    const rate = 24000;
    const buffer = ac.createBuffer(2, rate * 1.65, rate);
    const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
    let seed = 2309;
    const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
    for (let person = 0; person < 17; person++) {
      const pan = random() - .5;
      const beat = .187 + random() * .165;
      const timbre = (850 + random()*950) * Math.PI * 2 / rate;
      const distance = person < 4 ? .55 : .25;
      let time = person === 0 ? .01 : random() * .36;
      while (time < 1.38) {
        const level = distance * (.62 + .38*random()) * Math.min(1, (1.45-time)*2.5);
        const start = Math.round(time*rate);
        let prev = 0, body = 0, tail = 0;
        for (let i=0; i<rate*.14; i++) {
          const raw = 2*random()-1;
          const strike = (raw-prev*.65);
          prev = raw;
          const next = .44*strike + 1.77*Math.cos(timbre)*body - .81*tail;
          tail = body;
          body = next;
          const t = i / rate;
          const burst = Math.exp(-106*t) * Math.min(1,t*1600) + .23*Math.exp(-32*t);
          const v = level * (.68*body + .32*strike) * burst;
          left[start+i] += v*(1-pan);
          right[start+i] += v*(1+pan);
          left[start+i+577] += v*.22;
          right[start+i+733] += v*.22;
        }
        time += beat * (.89 + random()*.22);
      }
    }
    for (const ch of [left,right]) {
      for (let i=0; i<ch.length; i++) ch[i] = .52*Math.tanh(ch[i]*1.55);
    }
    return buffer;
  }

  const BUILTIN = {
    opening: '01-opening', deden: '02-question', buzz: '03-buzz',
    correct: '04-correct', wrong: '05-wrong', item: '06-item',
    countdown: '07-countdown', countdownEnd: '07-countdown',
    resultsBuildup: '08-roll', resultsReveal: '09-winner'
  };
  const KEYS = [...Object.keys(BUILTIN), 'resultsApplause'];
  const buffers = new Map();
  const urlFor = name => '/se/' + name + '.wav';

  // 司会の最初の操作の前にデコードする。再生時に通信を待たせない。
  async function preload() {
    const Decoder = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Decoder) return;
    const decoder = new Decoder(2, 1, 48000);
    await Promise.allSettled([...new Set(Object.values(BUILTIN))].map(async name => {
      const response = await fetch(urlFor(name));
      if (response.ok) buffers.set(name, await decoder.decodeAudioData(await response.arrayBuffer()));
    }));
  }
  preload().catch(() => {});

  // ============== IndexedDB（マイ音源ファイル保存） =====================
  const DB_NAME = 'quiz-buzzer-sounds';
  const STORE = 'files';
  const META_LS_KEY = 'quiz-buzzer-sound-modes';
  const META_NAME_KEY = 'quiz-buzzer-sound-names';

  function openDB() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('IndexedDB unsupported'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function saveFile(key, file) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(file, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  async function loadFile(key) {
    try {
      const db = await openDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch (_) { return null; }
  }
  async function deleteFileFromDB(key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
    });
  }

  // localStorage に mode と表示用ファイル名を保持
  function loadModes() {
    try { return JSON.parse(localStorage.getItem(META_LS_KEY)) || {}; }
    catch { return {}; }
  }
  function saveModes(m) { localStorage.setItem(META_LS_KEY, JSON.stringify(m)); }
  function loadNames() {
    try { return JSON.parse(localStorage.getItem(META_NAME_KEY)) || {}; }
    catch { return {}; }
  }
  function saveNames(n) { localStorage.setItem(META_NAME_KEY, JSON.stringify(n)); }

  const modes = loadModes();
  const names = loadNames();
  const muted = Object.keys(modes).length && Object.values(modes).every(mode => mode === 'off');
  KEYS.forEach(k => { if (!modes[k]) modes[k] = muted ? 'off' : 'synth'; });

  // 再生用 cached HTMLAudioElement
  const localCache = new Map(); // key -> { url, audio, name }

  async function loadLocalToCache(key) {
    const file = await loadFile(key);
    if (!file) {
      localCache.delete(key);
      return null;
    }
    if (localCache.has(key)) {
      try { URL.revokeObjectURL(localCache.get(key).url); } catch (_) {}
    }
    const url = URL.createObjectURL(file);
    const audio = new Audio(url);
    audio.preload = 'auto';
    const entry = { url, audio, name: names[key] || file.name || '音源' };
    localCache.set(key, entry);
    return entry;
  }

  async function init() {
    for (const k of KEYS) {
      if (modes[k] === 'local') {
        await loadLocalToCache(k);
      }
    }
  }
  init().catch(() => {});

  // 同じ合図を重ねず、タイマーの中断や結果画面の終了で止められるようにする。
  const active = new Map();
  // Match perceived levels while keeping headroom for overlapping classroom reactions.
  const fallbackMs = { opening: 1700, deden: 820, buzz: 240, correct: 2000, wrong: 850, item: 1150,
    countdownEnd: 640, resultsBuildup: 2300, resultsReveal: 1500 };
  function syncDucking() { music?.effect(Boolean(effectsLevel && active.size)); }
  function track(key, cancel) {
    active.set(key, cancel);
    syncDucking();
  }
  function stop(key) {
    active.get(key)?.();
    active.delete(key);
    syncDucking();
  }

  function playBuiltin(key, offset = 0, channel = key, onended) {
    const ac = ensureCtx();
    if (!ac || (ac.state === 'suspended' && navigator.userActivation?.isActive === false)) {
      onended?.();
      return;
    }
    if (key === 'resultsApplause' && !buffers.has(key)) buffers.set(key,applause(ac));
    const buffer = buffers.get(BUILTIN[key] || key);
    const output = ac.createGain();
    output.gain.value = key === 'resultsApplause' ? .72
      : buffer ? (global.QuizMusic?.effects[BUILTIN[key].slice(3)] ?? 1) : .54;
    output.connect(effectsBus);
    function fade() {
      output.gain.setTargetAtTime(0,ac.currentTime,.003);
      setTimeout(() => output.disconnect(),20);
    }
    if (buffer) {
      const source = ac.createBufferSource();
      source.buffer = buffer;
      source.connect(output);
      // 07-countdown は 3 秒のカウントと、時間切れの合図を分けて再生。
      const start = key === 'countdownEnd' ? 3 : offset;
      const end = key === 'countdown' ? 3 : buffer.duration;
      if (end <= start) {
        output.disconnect();
        onended?.();
        return;
      }
      source.start(0, start, end - start);
      const cancel = () => {
        fade();
        source.stop(ac.currentTime + .018);
      };
      track(channel, cancel);
      source.onended = () => {
        source.disconnect();
        output.disconnect();
        if (active.get(channel) !== cancel) return;
        active.delete(channel);
        syncDucking();
        onended?.();
      };
      return;
    }
    // WAV が読み込めなかったときは後から再生せず、その場で合成する。
    const tick = () => SYNTH[key](output);
    tick();
    const interval = key === 'resultsBuildup' ? 60 : key === 'countdown' ? 1000 : 0;
    const duration = key === 'countdown' ? (3 - offset) * 1000 : fallbackMs[key];
    const timer = setTimeout(() => {
      stop(channel);
      onended?.();
    }, duration);
    const loop = interval ? setInterval(tick, interval) : null;
    track(channel, () => {
      clearTimeout(timer);
      clearInterval(loop);
      fade();
    });
  }

  // Route user files and previews through the same volume slider. Older
  // browsers without Web Audio fall back to the media element's volume.
  function playLocal(audio, channel, loop, onended) {
    const ac = ensureCtx();
    if (!routed.has(audio) && ac?.createMediaElementSource) {
      try {
        ac.createMediaElementSource(audio).connect(effectsBus);
        routed.add(audio);
      } catch { /* Fall back to the original media path. */ }
    }
    if (!routed.has(audio)) {
      audio.volume = effectsLevel;
      direct.add(audio);
    }
    const cancel = () => {
      audio.onended = null;
      audio.pause();
      audio.loop = false;
      audio.currentTime = 0;
      direct.delete(audio);
    };
    audio.loop = loop;
    audio.currentTime = 0;
    audio.onended = () => {
      if (active.get(channel) !== cancel) return;
      stop(channel);
      onended?.();
    };
    track(channel,cancel);
    return audio.play().catch(error => {
      if (active.get(channel) === cancel) stop(channel);
      throw error;
    });
  }

  function play(key, offset = 0) {
    if (!KEYS.includes(key)) return;
    stop(key);
    if (modes[key] === 'synth') {
      playBuiltin(key, offset);
    } else if (modes[key] === 'local') {
      const audio = localCache.get(key)?.audio;
      if (!audio) return;
      playLocal(audio,key,key === 'countdown' || key === 'resultsBuildup').catch(() => {});
    }
  }

  function stopAll() {
    music?.stop(true);
    stopCountdown();
    for (const key of active.keys()) stop(key);
  }

  async function setMode(key, mode) {
    if (!KEYS.includes(key)) return;
    saveModes({ ...modes, [key]: mode });
    stop(key);
    modes[key] = mode;
    if (mode === 'local' && !localCache.has(key)) {
      await loadLocalToCache(key);
    }
  }
  function getMode(key) { return modes[key] || 'off'; }

  async function setLocalFile(key, file) {
    if (!KEYS.includes(key) || !file) return;
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    try {
      await new Promise((resolve, reject) => {
        audio.addEventListener('canplay', resolve, { once: true });
        audio.addEventListener('error', () => reject(new Error('unplayable')), { once: true });
        audio.preload = 'auto';
        audio.src = url;
      });
    } finally {
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
    }
    await saveFile(key, file);
    stop(key);
    names[key] = file.name || '音源';
    saveNames(names);
    await loadLocalToCache(key);
    modes[key] = 'local';
    saveModes(modes);
  }

  async function clearLocalFile(key) {
    if (!KEYS.includes(key)) return;
    await deleteFileFromDB(key);
    stop(key);
    if (localCache.has(key)) {
      try { URL.revokeObjectURL(localCache.get(key).url); } catch (_) {}
      localCache.delete(key);
    }
    delete names[key];
    saveNames(names);
    if (modes[key] === 'local') {
      modes[key] = 'off';
      saveModes(modes);
    }
  }

  function getLocalName(key) {
    if (localCache.has(key)) return localCache.get(key).name;
    return names[key] || '';
  }

  // 本番と同じ音源・区間を使い、試聴だけを独立して止める。
  function createPreview(key) {
    const local = modes[key] === 'local' && localCache.get(key);
    if (!local && modes[key] !== 'synth') return null;
    const channel = Symbol(key);
    return {
      async play() {
        stop(channel);
        const done = () => this.onended?.();
        if (local) return playLocal(new Audio(local.url), channel, false, done);
        playBuiltin(key, 0, channel, done);
      },
      pause() { stop(channel); }
    };
  }

  // 任意ファイルを試聴（保存はしない）
  function previewFile(file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    playLocal(new Audio(url),Symbol('file'),false).catch(() => {});
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 10000);
  }
  function previewSynth(key) {
    createPreview(key)?.play().catch(() => {});
  }

  function unlock() { ensureCtx(); }

  // 参加者や得点が更新されて同じ締切が届いても、音を頭から鳴らし直さない。
  let countdownTimer = null;
  let countdownDeadline = null;
  function startCountdown(remainingMs = 3000, deadline) {
    if (deadline != null && countdownDeadline === deadline) return;
    stopCountdown();
    if (!(remainingMs > 0)) return;
    countdownDeadline = deadline;
    const finish = performance.now() + remainingMs;
    countdownTimer = setTimeout(() => {
      const left = finish - performance.now();
      if (left <= 0) return;
      // 再接続時には、既に過ぎた秒の音を飛ばす。
      play('countdown', Math.max(0, 3 - left / 1000));
      countdownTimer = setTimeout(() => stop('countdown'), left);
    }, Math.max(0, remainingMs - 3000));
  }
  function stopCountdown() {
    clearTimeout(countdownTimer);
    countdownTimer = null;
    countdownDeadline = null;
    stop('countdown');
  }
  function playCountdownEnd() {
    stopCountdown();
    play('countdownEnd');
  }

  function startResultsBuildup() {
    stopResultsBuildup();
    play('resultsBuildup');
  }
  function stopResultsBuildup() {
    stop('resultsBuildup');
    stop('resultsReveal');
  }
  function playResultsReveal() { play('resultsReveal'); }
  function playResultsApplause() { play('resultsApplause'); }

  const controls = document.getElementById('music-controls');
  if (controls && global.QuizMusic) {
    music = global.QuizMusic.mount(controls, { context: ensureCtx, setEffects });
  }
  global.addEventListener('pagehide', stopAll);
  global.QuizSound = {
    KEYS,
    play, unlock, stop, stopAll,
    update: state => music?.update(state),
    setMode, getMode,
    setLocalFile, clearLocalFile, getLocalName,
    previewFile, previewSynth, createPreview,
    startCountdown, stopCountdown, playCountdownEnd,
    startResultsBuildup, stopResultsBuildup, playResultsReveal, playResultsApplause,
    // 後方互換
    dedenSound: () => play('deden'),
    correctSound: () => play('correct'),
    wrongSound: () => play('wrong'),
    buzzSound: () => play('buzz')
  };
})(window);
