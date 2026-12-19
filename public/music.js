// Original scores and instruments for クイズハヤオシア. No samples or requests.
((global) => {
  'use strict';
  const tracks = [
    { id: 'swing', title: '昼休みスイング', bpm: 104, detail: '木琴とエレピの軽いスイング' },
    { id: 'mystery', title: '推理の足音', bpm: 88, detail: '低い鼓動と、静かに響く鍵盤' },
    { id: 'rally', title: '放課後ラリー', bpm: 124, detail: 'ベースが弾む軽快なポップス' }
  ];
  // Same trims for the preview and the live host, keyed by sound file suffix.
  const effects = {
    opening: .89, question: 1.08, buzz: .82, correct: 1.05, wrong: .89,
    item: 1, countdown: .89, roll: 1.12, winner: .94
  };

  // Bass note, inner voices, melody. Each melody pair is [sixteenth, MIDI].
  // Each cue has two eight-bar phrases, with a different return to bar one.
  const scores = {
    swing: [
      [38,[54,61,64], [2,69, 5,73, 8,71, 10,66]],
      [43,[54,59,62], [4,69, 6,66, 10,62]],
      [42,[52,57,61], [2,64, 4,69, 7,71, 10,73, 14,69]],
      [35,[51,57,63], [0,66, 8,63, 10,66]],
      [40,[55,59,62], [2,67, 5,71, 8,69, 12,64]],
      [45,[55,59,61], [4,64, 6,67, 10,69, 14,71]],
      [38,[54,59,61], [0,66, 6,62, 10,64]],
      [45,[55,59,64], [10,64, 12,67, 14,69]],
      [43,[54,59,62], [2,71, 5,74, 8,69, 12,66]],
      [42,[52,57,61], [2,69, 6,64, 10,61]],
      [40,[55,59,62], [4,62, 7,66, 10,67, 14,71]],
      [45,[55,59,61], [0,69, 8,67]],
      [35,[54,57,62], [2,66, 5,71, 8,74, 10,73]],
      [40,[55,59,62], [2,71, 4,67, 8,64, 14,67]],
      [45,[55,59,61], [0,69, 6,64, 10,61]],
      [38,[54,59,64], [0,62, 10,66, 14,64]]
    ],
    mystery: [
      [38,[53,57,64], [0,69, 7,65, 12,64]],
      [38,[53,57,62], [3,62, 10,69]],
      [34,[53,57,62], [0,69, 7,65, 12,70]],
      [36,[52,55,62], [3,67, 10,64]],
      [31,[50,58,65], [0,65, 3,62, 9,58]],
      [34,[53,57,62], [3,62, 10,65]],
      [33,[52,55,62], [0,64, 7,62, 12,67]],
      [33,[52,55,61], [3,61]],
      [38,[53,57,64], [0,69, 7,72, 10,69, 13,64]],
      [41,[52,57,60], [3,65, 12,64]],
      [34,[53,57,62], [0,70, 3,69, 7,65, 12,62]],
      [36,[52,55,62], [6,64, 10,67]],
      [31,[53,58,62], [0,62, 3,67, 7,70]],
      [40,[50,55,58], [2,64, 10,62, 13,58]],
      [33,[52,55,62], [0,57, 7,62, 12,64]],
      [33,[52,55,61], [3,61, 13,64]]
    ],
    rally: [
      [45,[52,59,61], [0,64, 3,69, 6,71, 11,73, 14,71]],
      [40,[56,59,64], [2,68, 6,64, 12,71]],
      [42,[52,57,61], [0,69, 3,73, 6,76, 10,73]],
      [38,[54,57,64], [2,69, 6,66, 14,64]],
      [35,[54,57,62], [0,66, 3,69, 6,71, 11,74]],
      [38,[54,57,61], [2,73, 6,69, 11,66, 14,64]],
      [40,[52,57,59], [0,64, 6,69, 10,71]],
      [40,[56,59,62], [4,68, 10,64, 14,68]],
      [45,[52,59,61], [0,69, 3,73, 6,71, 10,64, 14,61]],
      [44,[52,59,64], [2,64, 6,68, 12,71]],
      [42,[52,57,61], [0,73, 6,76, 11,73, 14,69]],
      [40,[56,59,64], [2,71, 6,68]],
      [38,[54,57,61], [0,66, 3,69, 6,73, 11,76]],
      [35,[54,57,62], [2,74, 6,71, 10,69, 14,66]],
      [40,[56,59,62], [0,64, 3,68, 6,71, 11,68]],
      [45,[52,57,61], [0,69, 6,64]]
    ]
  };

  // Render only the selected loop, in small batches. Playback then needs a
  // single AudioBufferSource, with no JS clock or accumulated timing error.
  const rate = 24000;
  const tau = 2 * Math.PI;
  function* render(id) {
    const track = tracks.find(t => t.id === id);
    const bars = scores[id];
    const swing = id === 'swing', quiet = id === 'mystery';
    const length = Math.round(rate * 240 / track.bpm * bars.length);
    const step = length / (bars.length * 16);
    const left = new Float32Array(length), right = new Float32Array(length);
    let seed = 7103;
    const noise = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2147483648 - 1);
    const cache = new Map();
    function voice(kind, pitch) {
      const key = kind + pitch;
      if (cache.has(key)) return cache.get(key);
      const duration = { bass: .92, keys: 1.65, pad: 3, mallet: .85, pulse: .55, kick: .34, hat: .12, rim: .21 }[kind];
      const sample = new Float32Array(Math.round(duration * rate));
      const hz = 440 * 2 ** ((pitch - 69) / 12);
      let last = 0;
      for (let i = 0; i < sample.length; i++) {
        const t = i / rate, phase = tau * hz * t;
        const sine = Math.sin, exp = Math.exp;
        let tone;
        if (kind === 'keys') {
          // A short FM transient fades into a gently detuned electric piano.
          tone = (.78 * sine(phase + .64 * exp(-9*t) * sine(phase*2.006)) +
            .22 * sine(phase*1.003)) * exp(-2.5*t) * Math.min(1,t*110);
        } else if (kind === 'pad') {
          tone = (sine(phase*.997) + sine(phase*1.004) + .24*sine(phase*2.002)) *
            Math.min(1,t*2.5) * Math.min(1,(duration-t)*1.8);
        } else if (kind === 'bass') {
          tone = (sine(phase) + .36 * sine(phase*2) + .21 * sine(phase*3)*exp(-12*t)) * exp(-4*t);
        } else if (kind === 'mallet') {
          tone = sine(phase)*exp(-5*t) + .33*sine(phase*3.98)*exp(-24*t) + .15*sine(phase*5.51)*exp(-58*t);
        } else if (kind === 'pulse') {
          tone = (sine(phase) + .25*sine(phase*2.002) + .14*sine(phase*3)) * exp(-9*t);
        } else if (kind === 'kick') {
          tone = sine(tau*(57*t + 2.2*(1-exp(-52*t))))*exp(-16*t);
        } else {
          const raw = noise();
          const high = raw - last;
          last = raw;
          tone = kind === 'hat' ? high * exp(-52*t) :
            (.42*raw + .13*high + .52*sine(tau*192*t) + .27*sine(tau*431*t)) * exp(-27*t);
        }
        sample[i] = tone * Math.min(1,t*640,(duration-t)*45);
      }
      cache.set(key, sample);
      return sample;
    }
    for (let bar = 0; bar < bars.length; bar++) {
      const [root, chord, melody] = bars[bar];
      const note = (kind, pitch, at, beats, level, pan = 0) => {
        const sample = voice(kind,pitch);
        const lag = swing && at % 4 === 2 ? .35 : 0;
        const offset = Math.round((bar*16 + at + lag + (kind === 'hat' ? .025 * noise() : 0)) * step) + length;
        const count = Math.min(Math.round(beats * step), sample.length);
        const l = level * (1-pan), r = level * (1+pan);
        for (let k = 0; k < count; k++) {
          const p = (offset + k) % length;
          const value = sample[k] * Math.min(1,(count-k)/480);
          left[p] += l*value;
          right[p] += r*value;
        }
      };
      const turnaround = (bar+1) % 4 === 0;
      const sparse = bar === 7 || bar === 15;
      const next = bars[(bar+1)%bars.length][0];
      if (quiet) chord.forEach((p,i) => note('pad',p,0,17,.029,(i-1)*.36));
      note('bass',root,0,quiet ? 6 : 4,.32);
      if (!sparse) note('bass',root+7,6,2,.18);
      note('bass',swing ? root+7 : root,8,5,.24);
      if (!quiet && !sparse) note('bass',turnaround ? next-1 : root+12,14,2,.16);
      const accents = quiet ? [0] : swing ? [0,6,12] : [2,6,10,14];
      for (const at of accents) {
        if (sparse && at > 6) break;
        chord.forEach((pitch,i) => note('keys',pitch,at,quiet?10:swing?4:2,
          (at===0 ? .115 : .086), (i-1)*.26));
      }
      for (let i = 0; i < melody.length; i+=2) {
        const at = melody[i], pitch = melody[i+1];
        note(swing ? 'mallet' : 'pulse',pitch,at,6,quiet ? .105 : .149,.11);
        if (id === 'rally' && bar >= 8) note('mallet',pitch+12,at,3,.036,-.17);
        note('keys',pitch,at+3,5,.036,-.32);
      }
      if (quiet) for (const at of [2,5,8,11,14]) {
        note('pulse',chord[(at+bar)%3],at,2,.047,-.18);
      }
      for (const at of (quiet?[0,8]:swing?[0,6,10]:[0,4,8,12])) {
        if (!sparse || at<9) note('kick',0,at,4,quiet ? .17 : .27);
      }
      for (const at of (quiet ? [12] : [4,12])) note('rim',0,at+.04,2,quiet ? .041 : .135,-.12);
      for (let at = 0; at < 16; at+=2) {
        if ((sparse && at>=10) || (quiet && at%4===0)) continue;
        note('hat',at%4,at,1,.031 + (at%4 ? .024 : 0),.19);
      }
      if (turnaround && !quiet) {
        note('rim',1,14,1,.055,-.18);
        note('rim',2,15,1,.072,.12);
      }
      yield;
    }
    // Stereo early reflections wrap at the loop boundary along with the
    // notes. Preserve the mono centre for classroom speakers.
    const channels = [new Float32Array(length),new Float32Array(length)];
    const tap = (i, delay) => i >= delay ? i - delay : length + i - delay;
    let peak = 0, power = 0;
    for (let i = 0; i < length; i++) {
      const l = left[i] + .14*right[tap(i,781)] + .07*left[tap(i,1903)] + .045*right[tap(i,3761)];
      const r = right[i] + .14*left[tap(i,973)] + .07*right[tap(i,2107)] + .045*left[tap(i,4121)];
      channels[0][i] = l;
      channels[1][i] = r;
      peak = Math.max(peak,Math.abs(l),Math.abs(r));
      power += l*l + r*r;
      if (i%65536 === 0) yield;
    }
    const trim = Math.min(.72/peak,.079/Math.sqrt(power/(2*length)));
    for (const ch of channels) for (let i=0;i<length;i++) ch[i]*=trim;
    return { channels, rate, length };
  }

  function mount(root, { context, preview = false, onStart, setEffects }) {
    const storageKey = 'hayaoshia-mixer-v1';
    let prefs;
    try { if (!preview) prefs = JSON.parse(localStorage.getItem(storageKey)); } catch {}
    const level = (val, fallback) => Number.isInteger(val) && val >= 0 && val <= 100 ? val : fallback;
    const settings = {
      track: tracks.find(t => t.id === prefs?.track)?.id || tracks[0].id,
      music: level(prefs?.music, preview ? 55 : 35),
      effects: level(prefs?.effects,80)
    };
    // Only settings survive navigation. Never store the playback state.
    function save() {
      if (preview) return;
      try { localStorage.setItem(storageKey, JSON.stringify(settings)); } catch {}
    }
    const slider = (id, label) => '<label class="mix-level"><span>' + label +
      '</span><input type="range" min="0" max="100" id="' + id + '-volume"><output for="' + id + '-volume"></output></label>';
    root.innerHTML = '<div class="mix-head"><label for="music-track">' + (preview ? 'BGMを試聴' : 'BGM') +
      '</label><span class="mix-status" role="status"></span></div>' +
      '<div class="mix-row"><select id="music-track"></select>' +
      '<button type="button" id="music-toggle" class="btn"><i aria-hidden="true"></i><span></span></button></div>' +
      '<p class="mix-detail"></p><div class="mix-sliders">' + slider('music','BGM音量') +
      (preview ? '' : slider('effects','効果音量')) + '</div>' +
      '<p class="mix-help">' + (preview ? '試聴は20秒で止まります。司会席の設定には影響しません。' :
        '出題・回答中や効果音が鳴るときは、BGMが小さくなります。結果発表や通信切断で停止します。') + '</p>';
    const select = root.querySelector('select');
    const toggle = root.querySelector('#music-toggle');
    const quickStop = document.getElementById('music-stop');
    const status = root.querySelector('.mix-status');
    for (const t of tracks) select.add(new Option(t.title,t.id));
    select.value = settings.track;
    let request = 0, active = false, loading = false, effect = false, duck = 1;
    let player, fade, timer, cached;
    const track = () => tracks.find(t => t.id === settings.track);
    const volume = () => settings.music * .01 * duck * (effect ? .22 : 1);
    function mix() {
      if (!player) return;
      const { gain, context: ac } = player.bus;
      gain.setTargetAtTime(volume(),ac.currentTime,effect ? .025 : .088);
    }
    function display(message) {
      root.classList.toggle('mix-playing',active);
      toggle.querySelector('span').textContent = active ? 'BGMを停止' : preview ? '試聴する' : 'BGMを再生';
      if (quickStop) quickStop.hidden = !active;
      root.querySelector('.mix-detail').textContent = track().detail + '　' + track().bpm + ' BPM';
      status.textContent = message || (!active ? '停止中' : loading ? '準備中…' :
        !settings.music ? '消音中' : preview ? '試聴中' : duck < 1 ? '音量を抑えて再生中' : '再生中');
    }
    function release(immediate) {
      clearTimeout(timer);
      if (fade) fade();
      if (!player) return;
      const { source, bus } = player;
      const ac = bus.context;
      player = null;
      let end;
      fade = () => {
        clearTimeout(end);
        source.stop();
        source.disconnect();
        bus.disconnect();
        fade = null;
      };
      if (immediate || ac.state !== 'running') fade();
      else {
        bus.gain.setTargetAtTime(0,ac.currentTime,.017);
        end = setTimeout(fade,115);
      }
    }
    function stop(immediate = false, message = '') {
      request++;
      active = loading = false;
      release(immediate);
      display(message);
    }
    async function play() {
      const token = ++request;
      const id = settings.track;
      release(false);
      onStart?.();
      active = loading = true;
      display();
      try {
        const ac = context();
        if (!ac) throw new Error('No audio');
        if (ac.state !== 'running') {
          // A browser blocking audio can leave resume() pending indefinitely.
          timer = setTimeout(() => stop(true,'音声を開始できません。もう一度お試しください。'),4000);
          await ac.resume();
          if (token !== request) return;
          clearTimeout(timer);
        }
        if (cached?.id !== id) {
          const loop = render(id);
          let part, batch = performance.now();
          do {
            part = loop.next();
            if (performance.now()-batch > 7) {
              await new Promise(resolve => setTimeout(resolve,0));
              if (token !== request) return;
              batch = performance.now();
            }
          } while (!part.done);
          const { channels, rate, length } = part.value;
          const buffer = ac.createBuffer(2,length,rate);
          channels.forEach((channel,i) => buffer.getChannelData(i).set(channel));
          cached = { id, buffer };
        }
        const source = ac.createBufferSource(), bus = ac.createGain();
        source.buffer = cached.buffer;
        source.loop = true;
        bus.gain.value = 0;
        source.connect(bus).connect(ac.destination);
        source.start();
        player = { source, bus };
        loading = false;
        mix();
        display();
        if (preview) timer = setTimeout(() => stop(),20000);
      } catch {
        if (token === request) stop(true,'再生できません。端末の音声設定をご確認ください。');
      }
    }
    function bind(id, key) {
      const input = root.querySelector('#' + id + '-volume');
      const output = input.nextElementSibling;
      input.value = settings[key];
      function change() {
        settings[key] = Number(input.value);
        output.value = input.value + '%';
        input.setAttribute('aria-valuetext',output.value);
        if (key === 'music') mix();
        else setEffects(settings.effects / 100);
        display();
      }
      change();
      input.addEventListener('input',change);
      input.addEventListener('change',save);
    }
    bind('music','music');
    if (!preview) bind('effects','effects');
    select.addEventListener('change',() => {
      settings.track = select.value;
      save();
      if (active) play();
      else display();
    });
    toggle.addEventListener('click',() => active ? stop() : play());
    quickStop?.addEventListener('click',() => stop());
    global.addEventListener('pagehide',() => stop(true));
    // Switching to the projector tab should leave the host's music running.
    if (preview) document.addEventListener('visibilitychange',() => { if (document.hidden) stop(true); });
    return {
      stop,
      get active() { return active; },
      effect(value) {
        if (effect === value) return;
        effect = value;
        mix();
      },
      update(state) {
        if (state.results || !state.hostConnected) {
          if (active) stop();
          return;
        }
        const value = state.answeringId ? .3 : state.questionActive && !state.questionSettled ? .55 : 1;
        if (value === duck) return;
        duck = value;
        mix();
        if (active) display();
      }
    };
  }
  const api = { tracks, render, mount, effects };
  if (typeof module !== 'undefined') module.exports = api;
  if (global) global.QuizMusic = api;
})(typeof window === 'undefined' ? null : window);
