/* Quiz show art. Each scene has its own clock in seconds. The title also fits tall screens. */
(() => {
  'use strict';

  const navy = '#101940', lemon = '#ffdc47', ice = '#50e1ff', red = '#ff5336', white = '#fffdf4';
  const colors = {
    opening: ['#142568', '#3455e6'],
    question: ['#141f59', '#335dd6'],
    buzz: ['#112857', '#196cc5'],
    correct: ['#ad202a', '#f45237'],
    wrong: ['#151b41', '#364680'],
    item: ['#222067', '#513bde'],
    countdown: ['#0a163c', '#283f93'],
    roll: ['#0f122a', '#43318b'],
    winner: ['#262469', '#3546cc']
  };
  const tau = 2 * Math.PI;
  const { sin, cos } = Math;
  const cap = t => Math.max(0, Math.min(1, t));
  const out = t => 1 - (1 - cap(t)) ** 3;
  const back = t => 1 + 2.55 * (cap(t) - 1) ** 3 + 1.55 * (cap(t) - 1) ** 2;
  const font = size => '900 ' + size + 'px "Yu Gothic UI", "Hiragino Kaku Gothic ProN", Meiryo, sans-serif';
  const segmenter = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('ja');
  const hits = [0, .118, .235, .352, .52];
  const outlines = window.Path2D && Path2D.prototype.addPath && window.DOMMatrix && window.QuizLettering;
  const kana = outlines && outlines.hayaoshia.map(d => new Path2D(d));
  const quiz = outlines && outlines.quiz.map(d => new Path2D(d));
  const dashes = outlines && new Path2D(outlines.dashes);
  // Fixed trajectories let a paused preview and the same live frame match.
  const pieces = Array.from({ length: 64 }, (_, i) => ({
    side: i % 2 ? 1 : -1,
    speed: 180 + (i * 239 % 557),
    lift: i * 137 % 811 - 120,
    tint: [lemon, ice, red, white][Math.floor(i / 2) % 4]
  }));

  function createRenderer(p) {
    function block(x, y, scale, angle, draw) {
      if (scale <= 0) return;
      p.save();
      p.translate(x, y);
      if (angle) p.rotate(angle);
      if (scale !== 1) p.scale(scale, scale);
      draw();
      p.restore();
    }

    function paint(fill, stroke, width = 1) {
      if (fill) {
        p.fillStyle = fill;
        p.fill();
      }
      if (stroke) {
        p.strokeStyle = stroke;
        p.lineWidth = width;
        p.stroke();
      }
    }

    function shape(fill, points, stroke, width) {
      p.beginPath();
      for (let i = 0; i < points.length; i += 2) p.lineTo(points[i], points[i + 1]);
      p.closePath();
      paint(fill, stroke, width);
    }

    function rect(x, y, w, h, fill, radius = 0, stroke, width) {
      if (!radius) {
        p.fillStyle = fill;
        p.fillRect(x, y, w, h);
        return;
      }
      p.beginPath();
      p.roundRect(x, y, w, h, radius);
      paint(fill, stroke, width);
    }

    function disc(x, y, rx, ry, fill, stroke, width) {
      p.beginPath();
      p.ellipse(x, y, rx, ry, 0, 0, tau);
      paint(fill, stroke, width);
    }

    function arc(x, y, radius, percent, color, width, start = -tau / 4) {
      if (percent <= 0 || width <= 0) return;
      p.beginPath();
      p.arc(x, y, radius, start, start + percent * tau);
      paint(null, color, width);
    }

    function gradient(y1, y2, ...stops) {
      const g = p.createLinearGradient(0, y1, 0, y2);
      stops.forEach((color, i) => g.addColorStop(i / (stops.length - 1), color));
      return g;
    }

    function measure(text, size) {
      p.font = font(size);
      return p.measureText(text).width;
    }

    function label(text, x, y, size, color, stroke, weight, maxWidth = Infinity) {
      if (size < 1 || !text) return;
      const width = measure(text, size);
      const fit = width > maxWidth ? maxWidth / width : 1;
      p.save();
      p.translate(x, y);
      p.scale(fit, fit);
      if (stroke) {
        p.strokeStyle = stroke;
        p.lineWidth = weight;
        p.strokeText(text, 0, 0);
      }
      p.fillStyle = color;
      p.fillText(text, 0, 0);
      if (!/^\d+$/.test(text)) {
        p.strokeStyle = color;
        p.lineWidth = size * .034;
        p.strokeText(text, 0, 0);
      }
      p.restore();
    }

    // Keep long nicknames legible on the projection screen. Never split an emoji sequence.
    function nameLines(text, maxWidth, minSize) {
      if (measure(text, minSize) <= maxWidth) return [text];
      const letters = segmenter ? Array.from(segmenter.segment(text), s => s.segment) : Array.from(text);
      const mid = Math.ceil(letters.length / 2);
      return [letters.slice(0, mid).join(''), letters.slice(mid).join('')];
    }

    function badge(text, x, y, size = 36, bg = lemon) {
      if (size < 1) return;
      const width = Math.min(1020, measure(text, size) + 76);
      block(x, y, 1, -.032, () => {
        p.transform(1, 0, -.12, 1, 0, 0);
        rect(-width / 2, -size * .87, width, size * 1.7, bg, 9);
        label(text, 0, 0, size, navy, null, 0, width - 76);
      });
    }

    function star(x, y, radius, color, angle = 0) {
      block(x, y, radius, angle, () => shape(color, [0, -1, .22, -.22, .88, 0, .22, .22, 0, 1, -.22, .22, -.88, 0, -.22, -.22]));
    }

    function bolt(x, y, scale, angle) {
      block(x, y, scale, angle, () => shape(lemon, [-5, -44, 28, -44, 6, -7, 26, -7, -22, 48, -8, 7, -27, 7], navy, 3));
    }

    function beams(t, scene) {
      const [edge, center] = colors[scene];
      const bg = p.createRadialGradient(640, 380, 0, 640, 350, 850);
      bg.addColorStop(0, center);
      bg.addColorStop(1, edge);
      rect(0, 0, 1280, 720, bg);
      block(640, 352, 1, t * (scene === 'roll' ? .15 : .048), () => {
        for (let k = 0; k < 24; k++) {
          shape('#ffffff0b', [0, 0, 900, -64, 900, 41]);
          p.rotate(tau / 24);
        }
      });
      const light = gradient(0, 700, '#efffff47', '#c4ffff00');
      [10, 240, 1040, 1270].forEach((x, k) => {
        const dx = 180 * sin(t * 1.9 + k * 1.7) + (k < 2 ? 305 : -305);
        shape(light, [x - 40, -60, x + 40, -60, x + dx + 275, 760, x + dx - 275, 760]);
      });
      for (const side of [-1, 1]) block(640, 360, 1, 0, () => {
        p.scale(side, 1);
        for (let k = 0; k < 16; k++) {
          rect(499 + 16 * sin(k * .8 + t), k * 54 - 385, 190, 6, '#ffffff16');
          disc(608, k * 48 - 360, 4, 4, cos(t * 5 + k) > 0 ? lemon : '#ffffff59');
        }
      });
    }

    function confetti(t, count = 72) {
      const palette = [lemon, ice, red, white, '#fb91ca'];
      for (let k = 0; k < count; k++) {
        const x = k * 811 % 1300 + 30 * sin(t * 2 + k);
        const y = (k * 103 + (180 + k % 5 * 32) * t) % 850 - 100;
        if (x > 300 && x < 980 && y > 164 && y < 550) continue;
        block(x, y, 1, k + t * (3 + k % 6), () => {
          rect(-4, -10, 8 * (.32 + Math.abs(cos(t * 5 + k))), 20, palette[k % 5], 1);
        });
      }
    }

    function sparks(x, y, t, color = lemon, radius = 208) {
      if (t < 0 || t > 1) return;
      for (let k = 0; k < 18; k++) {
        const angle = k * tau / 18 + .1;
        const distance = radius * (.4 + out(t)) * (k % 2 ? .89 : 1.22);
        star(x + cos(angle) * distance, y + sin(angle) * distance, sin(t * Math.PI) * (k % 3 * 12 + 10), k % 2 ? white : color, .6 * t);
      }
    }

    function buzzer(x, y, scale, push) {
      block(x, y, scale, 0, () => {
        disc(0, 91, 178, 49, '#0a16457e');
        rect(-162, 16, 324, 55, navy, 18);
        disc(0, 62, 162, 70, navy);
        disc(0, 46, 162, 70, '#2d407c', navy, 5);
        disc(0, 20, 162, 72, gradient(-52, 90, '#576ab3', '#162349'), navy, 5);
        disc(0, 18, 142, 61, '#0b1233', '#869cec', 2);
        rect(-20, 99, 40, 6, lemon, 3);
        for (const side of [-1, 1]) {
          disc(140 * side, 29, 6, 3, '#14224d', '#a3b7ff', 1);
          rect(side * 140 - 3, 28, 6, 2, '#c7d6ff');
        }
        if (push > 0) {
          p.save();
          p.globalAlpha = push;
          disc(0, 18, 142, 61, null, lemon, 7);
          p.restore();
        }
        block(0, push * 14, 1, 0, () => {
          p.scale(1 + push * .013, 1 - push * .17);
          const cap = p.createRadialGradient(-35, -78, 12, 0, 0, 144);
          cap.addColorStop(0, '#ff8773');
          cap.addColorStop(.64, '#ef3426');
          cap.addColorStop(.91, '#b01a1a');
          cap.addColorStop(1, '#75101f');
          p.beginPath();
          p.moveTo(-124, 5);
          p.bezierCurveTo(-124, -147, 124, -147, 124, 5);
          p.bezierCurveTo(124, 83, -124, 83, -124, 5);
          paint(cap, navy, 5);
          p.beginPath();
          p.moveTo(103, 11);
          p.bezierCurveTo(76, 52, -55, 60, -102, 14);
          paint(null, '#ffb08588', 2.5);
          p.beginPath();
          p.moveTo(-95, -43);
          p.quadraticCurveTo(-72, -82, -32, -90);
          paint(null, '#fff0cf', 10);
          disc(-9, -92, 6, 5, white);
        });
      });
    }

    function trophy(t) {
      block(640, 230 + 9 * sin(t * 5), 1.07 * back(t / .55), .04 * sin(t * 6), () => {
        for (const side of [-1, 1]) block(0, 0, 1, 0, () => {
          p.scale(side, 1);
          p.beginPath();
          p.moveTo(82, -82);
          p.lineTo(153, -82);
          p.quadraticCurveTo(149, -1, 52, 10);
          paint(null, navy, 29);
          paint(null, '#ffc344', 16);
        });
        rect(-20, 18, 40, 90, '#f9ae22', 4, navy, 6);
        rect(-74, 98, 148, 28, navy, 7);
        rect(-53, 102, 106, 12, lemon, 2);
        p.beginPath();
        p.moveTo(-102, -105);
        p.bezierCurveTo(-100, 96, 100, 96, 102, -105);
        p.closePath();
        paint(gradient(-125, 100, '#fff99a', '#ffcb37', '#ff9123'), navy, 6);
        rect(-114, -121, 228, 27, lemon, 10, navy, 6);
        star(0, -34, 44, '#fffadd', .02);
        for (let i = 0; i < 4; i++) {
          star([100, -91, 60, -48][i], [-75, -105, 26, -69][i], sin(t * 7 + i * 2) * 25, white, .45 * t);
        }
      });
    }

    function arena(t, height, horizon) {
      const glow = p.createRadialGradient(640, horizon, 0, 640, horizon, Math.max(810, height * .64));
      glow.addColorStop(0, '#50cfff');
      glow.addColorStop(.49, '#3153e2');
      glow.addColorStop(1, '#0a164c');
      rect(0, 0, 1280, height, glow);
      block(640, horizon, 1, -.22 + .065 * t, () => {
        const reach = height + 900;
        for (let i = 0; i < 26; i++) {
          shape('#ffffff0e', [0, 0, reach, -reach * .072, reach, 0]);
          p.rotate(tau / 26);
        }
      });
      // Two tiers of lamps curve away towards the back of the arena.
      const dip = Math.min(305, height * .24);
      const bank = (x, y) => y - dip * ((x - 640) / 640) ** 2;
      const sweep = (y, color, width) => {
        p.beginPath();
        p.moveTo(-20, bank(-20, y));
        p.quadraticCurveTo(640, y + dip * (660 / 640) ** 2, 1300, bank(1300, y));
        paint(null, color, width);
      };
      const ring = horizon + 16;
      sweep(ring, '#122267', 115);
      sweep(ring - 49, '#55deff', 5);
      sweep(ring - 41, '#405def', 4);
      sweep(ring + 24, '#2842b1', 18);
      sweep(ring + 52, '#74c6ff', 4);
      for (let i = -29; i <= 29; i++) {
        const x = 640 + i * 23;
        const y = bank(x, ring);
        const light = sin(i * .54 - 6 * t);
        disc(x, y - 11, 9, 9, '#4868ea');
        disc(x, y - 11, 6, 6, light > .2 ? white : '#78abff');
        block(x, y + 25, 1, -Math.atan(2 * dip * (x - 640) / (640 * 640)), () =>
          rect(-7, -4, 14, 8, light > -.2 ? lemon : '#4474eb'));
      }
      const beam = gradient(0, ring, '#e9ffff00', '#aae9ff4a', '#d3ffffb8');
      for (const side of [-1, 1]) block(640, 0, 1, 0, () => {
        p.scale(side, 1);
        for (const x of [372, 560]) {
          const y = bank(x + 640, ring) - 50;
          const end = x - 170 + 270 * sin(t * 1.8 + x);
          shape(beam, [x - 6, y, end - 130, 0, end + 130, 0, x + 6, y]);
          star(x, y, 21, white);
        }
      });
      const floor = horizon + 165;
      rect(0, floor, 1280, height - floor, gradient(floor, height, '#101e7e00', '#142c90', '#071548'));
      for (let k = -10; k <= 10; k++) {
        const x = 640 + k * 115;
        shape('#5ab9ff35', [x, height, 640 + k * 30, floor, x + 4, height]);
      }
    }

    function burst(t, y) {
      if (t <= 0) return;
      for (let k = 0; k < 2; k++) {
        const progress = cap((t - .1 * k) / .62);
        if (progress > 0 && progress < 1) {
          const radius = 135 + 850 * out(progress);
          disc(640, y, radius, radius * .56, null, k ? lemon : white, 14 * (1 - progress));
        }
      }
      const drift = 1 - Math.exp(-t * 2.4);
      pieces.forEach(({ side, speed, lift, tint }, i) => {
        const x = 640 + side * (125 + speed * drift);
        const h = y + 45 - lift * t + 420 * t * t;
        block(x, h, 1, i + t * 5, () => rect(-5, -12, 11 * cos(i + 7 * t), 22, tint));
      });
    }

    function quizBanner(t, y, size) {
      block(640, y, size * back((t - .51) / .28), -.045, () => {
        p.transform(1, 0, -.16, 1, 0, 0);
        const wing = 286 * out((t - .73) / .31);
        for (const side of [-1, 1]) block(0, 0, 1, 0, () => {
          p.scale(side, 1);
          shape(lemon, [158, -11, 158 + wing, -11, 158 + wing * .83, 10, 158, 10]);
          shape(white, [158, 18, 158 + wing * .61, 18, 158 + wing * .54, 24, 158, 24]);
        });
        rect(-145, -48, 290, 101, navy, 7);
        rect(-140, -43, 280, 88, gradient(-43, 45, '#fff583', '#ffd127'), 4);
        if (!outlines) return label('クイズ', 0, 0, 68, navy);
        p.fillStyle = navy;
        quiz.forEach((path, i) => block(-107 + i * 73, -34, .68, 0, () => p.fill(path)));
      });
    }

    function titleLetters(t, y) {
      const kick = Math.sin(Math.PI * cap((t - .74) / .21));
      const settle = cap((t - .95) / 1.45);
      block(640, y - 9 * sin(settle * Math.PI), 1.89 + kick * .084 + .045 * settle, -.045, () => {
        if (!outlines) return label('ハヤオシア', 0, 0, 104, white, navy, 11);
        // Assemble the silhouettes first so adjacent letters share a continuous rim.
        const letters = new Path2D();
        let marks;
        kana.forEach((path, i) => {
          if (t < hits[i]) return;
          const progress = (t - hits[i]) / .235;
          const rise = 1 - out(progress);
          const matrix = new DOMMatrix()
            .translate((i - 2) * 109 - 14 * rise, -56 * rise)
            .rotate(-15 * rise).scale(.48 + .52 * back(progress))
            .skewX(-10).translate(-50, -50);
          letters.addPath(path, matrix);
          if (i === 3) marks = matrix;
        });
        const rim = (dy, color, width) => {
          p.save();
          p.translate(0, dy);
          p.strokeStyle = color;
          p.lineWidth = width;
          p.stroke(letters);
          p.restore();
        };
        rim(12, '#08134a91', 17);
        rim(7, '#0c1845', 17);
        rim(4, '#ffb515', 15);
        rim(0, '#fff199', 15);
        rim(0, '#101d4c', 11);
        p.fillStyle = gradient(-42, 56, '#ffffff', '#ffffff', '#a3dfff');
        p.fill(letters);
        if (marks) {
          p.save();
          p.transform(marks.a, marks.b, marks.c, marks.d, marks.e, marks.f);
          p.fillStyle = gradient(0, 65, '#ff6542', '#ed232a');
          p.fill(dashes);
          p.restore();
        }
        const glint = (t - .9) * 1210 - 355;
        if (glint > -360 && glint < 350) {
          p.clip(letters);
          shape('#ffffff9c', [glint, -64, glint + 54, -64, glint - 27, 64, glint - 81, 64]);
        }
      });
    }

    // The two trails land on the cap on the downbeat, before the rim lights up.
    function launch(t, y) {
      const head = (t - .16) / .59;
      if (head < 0 || head > 1.32) return;
      for (const side of [-1, 1]) {
        for (let k = 17; k >= 0; k--) {
          const v = head - .018 * k;
          if (v < 0 || v > 1) continue;
          const x = 640 + side * (806 * (1 - v) + 34);
          const h = y + 122 * (1 - v) - 185 * sin(v * Math.PI) - 56;
          const radius = (1 - k / 18) * 14;
          disc(x, h, radius * 1.46, radius, k > 3 ? '#90eaff99' : '#fff4b9');
          if (!k) star(x, h, 35, white, v * 3);
        }
      }
    }

    function opening(t) {
      const scale = p.canvas.width / 1280;
      const height = p.canvas.height / scale;
      p.setTransform(scale, 0, 0, scale, 0, 0);
      const tall = cap((height - 720) / 1170);
      const titleY = height / 2 + 122 + 150 * tall;
      const bannerY = titleY - 159 - 84 * tall;
      const size = .71 + .99 * tall;
      const keyY = bannerY - size * 153;
      arena(t, height, titleY - 88);
      launch(t, keyY);
      burst(t - .75, keyY);
      const push = sin(Math.PI * cap((t - .625) / .25)) ** 2;
      buzzer(640, keyY, size * (.78 + .22 * back(t / .44)), push);
      block(640, keyY - size * 105, size * back((t - .75) / .2), 0, () => {
        bolt(0, -57, .93, .1);
        for (const side of [-1, 1]) block(108 * side, -28, 1, side * .66, () =>
          rect(-11, -32, 22, 64, lemon, 3, navy, 3));
      });
      quizBanner(t, bannerY, 1 + .37 * tall);
      titleLetters(t, titleY);
      // Follow the shine across the face of the lettering.
      for (const [x, h, at] of [[211, -65, 1.04], [796, -89, 1.25], [1080, 6, 1.42]]) {
        const f = cap((t - at) / .39);
        star(x, titleY + h, 27 * sin(Math.PI * f), white, f * 1.15);
      }
      for (const side of [-1, 1]) {
        const at = side < 0 ? .865 : .98;
        const pulse = 30 * sin(Math.PI * cap((t - at) / .32));
        star(640 + side * 513, titleY - side * 122, back((t - at) / .24) * 22 + pulse, white, .16);
      }
    }

    function question(t, { number }) {
      const w = 540 * out(t / .28);
      block(640, 360, 1, -.075, () => {
        p.transform(1, 0, -.15, 1, 0, 0);
        rect(-w, -160, w * 2, 320, navy, 13);
        for (const side of [-1, 1]) {
          rect(-w, 163 * side - 7, w * 2, 14, lemon, 6);
          rect(-w, 186 * side - 3, w * 2, 6, white, 3);
          label(side === 1 ? '問' : '第', side * (332 + 480 * (1 - out(t / .38))), -4, 182, white);
        }
        label(String(number ?? 1), 0, 0, 270 * back((t - .13) / .35), lemon, null, 0, 424);
      });
      sparks(640, 355, (t - .27) * 1.5, lemon, 286);
    }

    function teamRibbon(team, points, max) {
      const note = Number.isFinite(points) ? (points > 0 ? '  +' : '  ') + points + '点' : '';
      const w = Math.min(max, Math.max(246, measure(team.name + note, 54) + 70)) / 2;
      shape(team.color, [-w+16,-43, w+12,-43, w-16,43, -w-12,43], navy, 9);
      label(team.name + note, 0, 0, 54, navy, null, 0, 2*w-48);
    }

    function buzz(t, { name, team }) {
      buzzer(315, 342, 1.34, cap(1 - Math.abs(.11 - t) * 8));
      sparks(315, 356, t * 1.3, ice, 170);
      block(872 + 740 * (1 - out(t / .32)), 364, 1, -.06, () => {
        if (team) block(0, -109, 1, 0, () => teamRibbon(team, null, 594));
        else {
          badge('回答権', 0, -105, 44);
          bolt(170, -105, .91, .12);
        }
        const lines = nameLines(name || '回答者', 612, 64);
        if (lines.length === 1) label(lines[0], 0, 45, 150, white, navy, 13, 612);
        else lines.forEach((line, i) => label(line, 0, 10 + i * 88, 77, white, navy, 10, 612));
      });
    }

    function verdict(t, correct, { team, points } = {}) {
      const shake = correct ? 0 : sin(t * 46) * 18 * (1 - out((t - .18) / .38));
      if (correct) {
        confetti(t);
        sparks(640, 318, (t - .27) * 1.35, lemon, 211);
      }
      block(640 + shake, 275, back(t / .31), -.09, () => {
        disc(0, 7, 182, 182, navy);
        disc(0, 0, 182, 182, white, navy, 9);
        if (correct) {
          arc(0, 0, 117, out((t - .04) / .32), red, 40, -.66 * tau);
        } else {
          for (const side of [-1, 1]) {
            const x = out((t - (side === 1 ? .11 : 0)) / .21);
            if (!x) continue;
            p.beginPath();
            p.moveTo(side * 88, -88);
            p.lineTo(side * (88 - 176 * x), -88 + 176 * x);
            paint(null, '#304db8', 44);
          }
        }
      });
      const ribbon = correct && team;
      if (t > .15) block(640, (ribbon ? 508 : 553) + 156 * (1 - out((t - .15) / .23)), 1, -.04, () => {
        label(correct ? '正解！' : '不正解', 0, 0, 121, white, navy, 19);
      });
      if (ribbon) block(640, 636, back((t - .23) / .29), -.025, () => teamRibbon(team, points, 930));
    }

    function item(t, { item }) {
      block(640, 308, back(t / .46), -.05, () => {
        if (item === 'シールド') {
          const shield = new Path2D('M-152 -106L0 -183L152 -106L142 28Q129 116 0 171Q-129 116 -142 28Z');
          p.fillStyle = gradient(-186, 175, white, ice, '#2ca7f4');
          p.fill(shield);
          p.strokeStyle = navy;
          p.lineWidth = 12;
          p.stroke(shield);
          p.scale(.82, .82);
          p.fillStyle = gradient(-180, 168, '#446cf5', navy);
          p.fill(shield);
          shape(lemon, [10, -125, 70, -125, 12, -15, 72, -15, -34, 99, -12, 16, -73, 16], white, 6);
        } else {
          block(0, 0, 1, t * .28, () => {
            const burst = [];
            for (let k = 0; k < 24; k++) {
              const r = k % 2 ? 123 : 186;
              burst.push(cos(k * tau / 24) * r, sin(k * tau / 24) * r);
            }
            shape(gradient(-180, 180, white, ice, '#2ca7f4'), burst, navy, 9);
          });
          bolt(0, -5, 3.1, .08);
        }
      });
      sparks(640, 292, (t - .45) * 1.5, ice);
      for (let k = 0; k < 2; k++) {
        const v = cap((t - .51 - .14 * k) / .62);
        p.save();
        p.globalAlpha = sin(v * Math.PI);
        arc(640, 300, 185 + v * 175, 1, ice, 8 * (1 - v));
        p.restore();
      }
      if (t > .32) badge((item || 'アイテム') + '発動', 640, 593 - 48 * out((t - .32) / .28), 61);
    }

    function countdown(t) {
      if (t >= 3) {
        badge('時間切れ', 640, 370, 112 * back((t - 3) / .37), '#ffb04f');
        return;
      }
      const fraction = t % 1;
      const color = [ice, lemon, '#ff7456'][Math.floor(t)];
      disc(640, 360, 236, 236, navy);
      arc(640, 360, 224, 1, '#2e4279', 18);
      arc(640, 360, 224, 1 - fraction, color, 18);
      block(640, 360, 1, 0, () => {
        for (let k = 0; k < 36; k++) {
          rect(-3, -274, 6, 19, k < 36 * (1 - fraction) ? color : '#384a86', 2);
          p.rotate(tau / 36);
        }
      });
      label(String(3 - Math.floor(t)), 640, 360, 280 + 54 * (1 - out(fraction / .24)), white);
    }

    function roll(t) {
      const progress = cap(t / 2.3);
      for (let k = 0; k < 28; k++) {
        const h = 20 + 100 * (.5 + .5 * sin(28 * t + 5 * k)) * progress;
        rect(168 + 34 * k, 357 - h, 18, 2 * h, lemon, 8);
      }
      block(640, 350, 1 + .32 * progress, 0, () => {
        rect(-308, -82, 616, 164, navy, 14);
        label('優勝は…', 0, 0, 103, white);
      });
      for (let k = 0; k < 3; k++) disc(566 + 74 * k, 550, 14, 14, t > .55 + k * .58 ? lemon : '#ffffff44');
    }

    function streamers(t) {
      // Rolled strips, thrown in from the wings with staggered starts and gravity.
      for (let i = 0; i < 8; i++) {
        const age = t - .14 - i * .061;
        if (age < 0 || age > 2.4) continue;
        const side = i % 2 ? 1 : -1;
        for (let k = 0; k < 29; k++) {
          const a = age - k * .012;
          if (a < 0) break;
          const twist = a * 22 + i * .58;
          const x = 640 + side * (718 - (380 + (i * 47) % 164) * (1 - Math.exp(-a * 1.8)) + 24 * sin(twist));
          const y = 570 - (1310 + i * 35) * a + 870 * a * a;
          if (y > 743) continue;
          block(x, y, 1, -.52 * side + .75 * sin(twist), () => {
            rect(-6, -11, 13, 23, cos(twist) > 0 ? (i % 4 < 2 ? lemon : ice) : (i % 4 < 2 ? '#ff942b' : '#4082ea'));
          });
        }
      }
    }
    function winner(t, { name, teamRule, team, score }) {
      streamers(t);
      confetti(t, 145);
      sparks(640, 248, t * .95, lemon, 221);
      sparks(640, 273, (t - 1.42) * 1.42, ice, 281);
      trophy(t);
      if (t > .23) block(640, 482 + 210 * (1 - out((t - .23) / .32)), 1, -.047, () => {
        const names = Array.isArray(name) ? name : [name];
        const tie = names.length > 1;
        const heading = tie ? '同点優勝' : '優勝';
        let text = names.join('・');
        if (tie && measure(text, 44) > 890) text = names.length + (teamRule ? 'チーム' : '人');
        const lines = tie ? [text] : nameLines(text, 890, 53);
        const inline = measure(heading + '　' + text, 80) <= 860;
        const width = inline ? Math.max(352, measure(heading + '　' + text, 80) / 2 + 35) : 468;
        for (const side of [-1, 1]) {
          shape(!tie && team ? team.color : '#dd382e', [side * (width - 46), -38, side * (width + 110), -45,
            side * (width + 55), 14, side * (width + 114), 91, side * (width - 52), 89], navy, 6);
        }
        rect(-width, -84, width * 2, 164, lemon, 6, navy, 9);
        if (inline) label(heading + '　' + text, 0, -2, 102, navy, null, 0, 2 * width - 52);
        else {
          badge(heading, 0, -98, 39, white);
          lines.forEach((line, i) => {
            const one = lines.length === 1;
            label(line, 0, one ? 3 : -29 + i * 69, one ? 88 : 59, navy, null, 0, 890);
          });
        }
      });
      label(teamRule ? score + '点　おめでとう！' : 'おめでとう！', 640, 633, 47 * back((t - .56) / .31), white, navy, 8);
    }

    const scenes = { opening, question, buzz, correct: (t, data) => verdict(t, true, data), wrong: t => verdict(t, false), item, countdown, roll, winner };
    return (scene, time, data) => {
      p.save();
      p.setTransform(p.canvas.width / 1280, 0, 0, p.canvas.height / 720, 0, 0);
      p.lineCap = 'round';
      p.lineJoin = 'round';
      p.textAlign = 'center';
      p.textBaseline = 'middle';
      if (scene !== 'opening') beams(time, scene);
      scenes[scene](time, data);
      p.restore();
    };
  }

  const renderers = new WeakMap();
  function draw(canvas, scene, time, data = {}) {
    if (!Object.hasOwn(colors, scene)) return;
    if (!renderers.has(canvas)) renderers.set(canvas, createRenderer(canvas.getContext('2d', { alpha: false })));
    renderers.get(canvas)(scene, Math.max(0, time), data);
  }
  window.QuizArt = { draw };
})();
