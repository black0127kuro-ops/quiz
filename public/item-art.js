/* Original spot illustrations on a 120 × 64 drawing surface. */
(() => {
  'use strict';

  const navy = '#122254';
  const cream = '#fffef5';
  const brick = '#ec433c';
  const gold = '#ffb627';
  const straw = '#ffdf72';
  const shadow = '#b0bee9';
  const tau = Math.PI * 2;
  const paths = new Map();
  const clamp = n => Math.max(0, Math.min(1, n));
  function ease(n) {
    const t = clamp(n);
    return t * t * (3 - 2 * t);
  }
  const step = (t, a, b) => ease((t - a) / (b - a));

  function paint(c, fill, stroke, width, path) {
    if (fill) {
      c.fillStyle = fill;
      path ? c.fill(path) : c.fill();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      path ? c.stroke(path) : c.stroke();
    }
  }
  function shape(c, source, fill = cream, stroke = navy, width = 1.7) {
    if (!paths.has(source)) paths.set(source, new Path2D(source));
    paint(c, fill, stroke, width, paths.get(source));
  }
  function oval(c, x, y, rx, ry, fill, stroke = null, width = 1.5) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, tau);
    paint(c, fill, stroke, width);
  }
  function line(c, x1, y1, x2, y2, color = navy, width = 1.5) {
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    paint(c, null, color, width);
  }
  function coin(c, x, y, r, rotation = 0) {
    c.save();
    c.translate(x, y);
    c.rotate(rotation);
    oval(c, 1.1, 1.6, r, r, navy);
    oval(c, 0, 0, r, r, gold, navy);
    oval(c, 0, 0, r * .72, r * .72, null, cream, 1);
    line(c, -r * .22, r * .34, r * .22, -r * .34, navy, 1.3);
    c.restore();
  }
  function crown(c) {
    shape(c, 'M-12 -6 L-6 -2 L0 -10 L6 -2 L12 -6 L9 5 H-9 Z', gold);
    line(c, -8, 2, 8, 2, navy, 1.2);
  }

  function hourglass(c, t) {
    const flow = step(t, .1, .90);
    c.translate(60, 32);
    c.rotate(-.11 * (1 - step(t, 0, .25)));
    oval(c, 1, 25, 24, 2.2, shadow);
    shape(c, 'M-15 -18 H15 C15 -8 8 -5 2 0 C8 5 15 9 15 18 H-15 C-15 9 -8 5 -2 0 C-8 -5 -15 -8 -15 -18Z', cream);
    c.save();
    c.beginPath();
    c.moveTo(-13, -17); c.lineTo(13, -17); c.bezierCurveTo(13, -10, 6, -5, 0, -2);
    c.bezierCurveTo(-6, -5, -13, -10, -13, -17); c.clip();
    c.fillStyle = gold;
    c.fillRect(-15, -15 + flow * 11, 30, 17);
    c.restore();
    c.beginPath();
    c.moveTo(-12, 17); c.quadraticCurveTo(-5, 15 - 4 * flow, 0, 14 - 11 * flow);
    c.quadraticCurveTo(6, 15 - 4 * flow, 12, 17); c.closePath(); paint(c, gold, null, 0);
    for (let i = 0; i < 3; i++) {
      const y = 1 + (t * 24 + i * 3) % 9;
      if (y < 15 - 11 * flow) oval(c, i % 2 ? -.4 : .4, y, .85, .95, brick);
    }
    line(c, -19, -20, -19, 20, navy, 2.4);
    line(c, 19, -20, 19, 20, navy, 2.4);
    shape(c, 'M-21 -23 H21 V-19 H-21 Z M-21 19 H21 V23 H-21 Z', brick);
    shape(c, 'M-11 -15 Q-10 -10 -7 -8', null, cream, 1.7);
  }

  function quietSteal(c, t) {
    const take = step(t, .12, .9);
    const x = 91 - 38 * take;
    oval(c, 65, 51, 38, 2, shadow);
    line(c, 72, 46, 93, 46, gold, 1.2);
    line(c, 81, 42, 97, 42, gold, 1);
    coin(c, x, 37 - Math.sin(take * Math.PI) * 3, 9, -take * 3);
    c.translate(3 * Math.sin(take * Math.PI), 0);
    shape(c, 'M22 37 L34 30 L44 32 L56 29 Q61 28 61 31 L47 38 L59 37 Q63 37 62 40 L48 46 Q43 48 36 47 L29 50 Z', navy);
    shape(c, 'M15 34 L26 29 L36 46 L24 53 Z', cream);
    shape(c, 'M11 37 L18 33 L27 51 L19 54 Z', brick);
    line(c, 36, 38, 44, 35, straw, 1);
    line(c, 40, 42, 47, 39, straw, 1);
  }

  function loudSteal(c, t) {
    const roll = step(t, .12, .88);
    c.save();
    c.translate(-2 * Math.sin(roll * Math.PI), 0);
    shape(c, 'M32 35 L40 35 L44 49 L39 51 L34 46 Z', gold);
    shape(c, 'M22 27 H33 L61 13 L65 37 L36 37 L26 40 L21 36 Z', brick);
    shape(c, 'M24 29 L32 28 L35 35 L26 37 Z', cream);
    c.save(); c.translate(63, 25); c.rotate(-.16);
    oval(c, 0, 0, 5, 13, cream, navy);
    oval(c, .7, 0, 2.3, 8.4, navy); c.restore();
    c.restore();
    const x = 72 + 18 * roll, y = 25 - Math.sin(roll * Math.PI) * 9;
    coin(c, x, y, 7.3, roll * 3);
    line(c, 77, 9, 80 + 4 * roll, 5, brick, 2);
    line(c, 93, 14, 97 + 4 * roll, 11, brick, 1.7);
    line(c, 84, 35, 88 + 5 * roll, 38 + 2 * roll, brick, 2);
  }

  function flipBoard(c, t) {
    const swing = Math.cos(Math.PI * step(t, .08, .91));
    oval(c, 61, 54, 32, 2, shadow);
    shape(c, 'M30 30 H34 V50 H39 V53 H25 V50 H30 Z M86 30 H90 V50 H95 V53 H81 V50 H86 Z', navy);
    line(c, 30, 32, 90, 32, gold, 2);
    c.save();
    c.translate(60, 32);
    c.scale(1, Math.abs(swing) < .04 ? .04 : swing);
    shape(c, 'M-23 -15 H23 V15 H-23 Z', cream);
    shape(c, 'M-22 -14 H-10 L-22 -2 Z', brick, null);
    shape(c, 'M-6 7 V-7 H5 V-4 H-2 V0 H4 V3 H-2 V7 Z', navy, null);
    line(c, 9, -5, 16, -5, gold, 2); line(c, 9, 0, 14, 0, gold, 2);
    c.restore();
    oval(c, 32, 32, 2.4, 2.4, gold, navy, 1);
    oval(c, 88, 32, 2.4, 2.4, gold, navy, 1);
    shape(c, 'M23 31 Q16 17 32 12 M27 10 L32 12 L29 17', null, brick, 1.8);
  }

  function book(c, t) {
    const opening = step(t, .04, .47) - .66 * step(t, .80, 1);
    const spread = .32 + .68 * opening;
    oval(c, 60, 49, 16 + 23 * spread, 2.7, shadow);
    c.save();
    c.translate(60, 42);
    c.scale(spread, 1);
    shape(c, 'M-34 -23 Q-17 -27 0 -16 Q17 -27 34 -23 V6 Q17 3 0 11 Q-17 3 -34 6 Z', brick);
    shape(c, 'M-32 -26 Q-15 -29 0 -18 V7 Q-15 -2 -32 1 Z', cream);
    shape(c, 'M0 -18 Q15 -29 32 -26 V1 Q15 -2 0 7 Z', straw);
    for (const y of [-19, -13, -7]) {
      c.beginPath(); c.moveTo(-27, y); c.quadraticCurveTo(-15, y - 1, -6, y + 5);
      c.moveTo(6, y + 5); c.quadraticCurveTo(16, y - 1, 27, y);
      paint(c, null, navy, 1.3);
    }
    shape(c, 'M17 -23 L21 -24 V-10 L19 -12 L17 -9 Z', brick, null);
    c.restore();
  }

  function questionBonus(c, t) {
    const feed = step(t, .06, .84);
    oval(c, 61, 54, 30, 2.2, shadow);
    c.save(); c.translate(44 + feed * 6, 32 - 3 * feed); c.rotate(-.17);
    shape(c, 'M-18 -19 H16 V19 H-18 Z', straw);
    shape(c, 'M-15 -15 H10 M-15 -11 H5', null, gold, 1.5);
    c.restore();
    c.save(); c.translate(60, 29 + feed * 3);
    shape(c, 'M-17 -21 H18 V17 L13 21 L9 18 L5 21 L1 18 L-3 21 L-7 18 L-11 21 L-17 17 Z', cream);
    line(c, -13, -15, 14, -15, brick, 2);
    oval(c, -2, -1, 6, 7.5, null, navy, 3);
    line(c, -1, 0, 8, 9, navy, 2.5);
    c.restore();
    const y = 45 - feed * 9;
    oval(c, 82, y, 9, 9, brick, navy);
    line(c, 78, y, 86, y, cream, 2); line(c, 82, y - 4, 82, y + 4, cream, 2);
  }

  function turtle(c, t) {
    const walk = step(t, .06, .93), stride = Math.sin(t * tau * 1.5) * 2.4;
    line(c, 21, 48, 96, 48, shadow, 1.5);
    c.translate(48 + walk * 12, 32);
    shape(c, 'M-23 5 L-29 10 L-18 9 Z', gold);
    line(c, -10, 9, -13 + stride, 15, navy, 3.4);
    line(c, 9, 8, 12 - stride, 15, navy, 3.4);
    shape(c, 'M11 4 Q18 5 21 0 Q23 -6 29 -5 Q35 -4 34 1 Q33 5 27 6 L20 12 L10 12 Z', gold);
    oval(c, 29.5, -1.7, 1.15, 1.15, navy);
    shape(c, 'M-22 7 Q-21 -9 -8 -14 Q8 -19 18 -4 L22 7 Q1 14 -22 7 Z', navy);
    shape(c, 'M-17 4 Q-16 -4 -10 -8 L-5 -3 L-8 4 Z M-7 -10 Q-1 -14 5 -12 L8 -6 L2 -2 L-4 -4 Z M8 -10 Q13 -8 16 -3 L17 2 L10 2 L7 -4 Z', straw, null);
    line(c, -23, 7, 21, 7, gold, 2.6);
    line(c, -36, 0, -29, 0, brick); line(c, -39, 5, -34, 5, brick);
  }

  function lucky(c, t) {
    const bloom = step(t, .01, .58);
    c.save(); c.translate(53, 28); c.rotate(-.24 + .22 * bloom);
    shape(c, 'M0 0 Q6 11 1 23 L4 25 Q12 12 3 0 Z', navy, null);
    for (let i = 0; i < 4; i++) {
      c.save(); c.rotate((i + .5) * Math.PI / 2);
      c.scale(.68 + .32 * bloom, .68 + .32 * bloom);
      shape(c, 'M0 1 C-5 -4 -13 -9 -10 -15 C-7 -20 -2 -18 0 -14 C3 -21 11 -19 11 -13 C10 -7 4 -2 0 1Z', i % 2 ? gold : straw);
      line(c, 0, -1, 0, -10, navy, 1);
      c.restore();
    }
    oval(c, 0, 0, 3, 3, brick, navy, 1);
    c.restore();
    for (let i = 0; i < 3; i++) {
      const rise = step(t, .12 + .1 * i, .67 + .1 * i);
      coin(c, 75 + 5 * i, 45 - 8 * i - 6 * rise, 4.2, -.4 + rise);
    }
  }

  function shield(c, t, phase) {
    const blocked = phase === 'block';
    const hit = blocked ? Math.sin(Math.PI * clamp((t - .44) / .38)) : 0;
    c.save(); c.translate(65 + hit * 3, 31 + (blocked ? 0 : 3 * (1 - step(t, 0, .6)))); c.rotate(-.09 + hit * .11);
    shape(c, 'M-20 -17 Q-9 -16 0 -22 Q9 -16 20 -17 V1 Q18 15 0 25 Q-18 15 -20 1 Z', gold);
    shape(c, 'M-16 -13 Q-7 -12 0 -17 Q7 -12 16 -13 V0 Q14 11 0 20 Q-14 11 -16 0 Z', navy);
    shape(c, 'M-13 1 L0 -9 L13 1 V7 L0 -2 L-13 7 Z', cream, null);
    oval(c, 0, 11, 2, 2, brick);
    c.restore();
    if (blocked) {
      const out = step(t, .45, .95);
      const x = 13 + 34 * step(t, .02, .44) - 20 * out;
      const y = 32 - 17 * out;
      c.save(); c.translate(x, y); c.rotate(-.18 - out * 1.25);
      shape(c, 'M-11 -3 H0 L5 0 L0 3 H-11 L-8 0 Z', brick); c.restore();
      if (t > .42 && t < .88) {
        line(c, 44, 22, 40, 16, brick, 1.8); line(c, 42, 27, 35, 24, brick, 1.6);
      }
    } else {
      const settled = step(t, .10, .75);
      line(c, 30 + 5 * settled, 25, 38 + 5 * settled, 28, gold, 2);
      line(c, 29 + 5 * settled, 33, 37 + 5 * settled, 33, gold, 1.5);
    }
  }

  function stopwatch(c, t) {
    const cut = step(t, .13, .85);
    const press = Math.sin(Math.PI * step(t, .02, .43)) * 3;
    c.translate(60, 35);
    shape(c, 'M-3 -23 H3 V-18 H-3 Z M11 -18 L16 -23 L20 -20 L15 -16 Z', navy);
    c.save(); c.translate(0, press); shape(c, 'M-6 -27 H6 V-23 H-6 Z', brick); c.restore();
    oval(c, 1.5, 2, 21, 21, navy);
    oval(c, 0, 0, 21, 21, cream, navy, 2);
    c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 17, -Math.PI / 2, -Math.PI / 2 + 1.88 * cut); c.closePath();
    paint(c, straw, null, 0);
    for (let i = 0; i < 10; i++) {
      const a = i * tau / 10 - Math.PI / 2;
      line(c, Math.cos(a) * 15, Math.sin(a) * 15, Math.cos(a) * 17.5, Math.sin(a) * 17.5, navy, 1.5);
    }
    const angle = -Math.PI / 2 + 1.88 * cut;
    line(c, -3 * Math.cos(angle), -3 * Math.sin(angle), 14 * Math.cos(angle), 14 * Math.sin(angle), brick, 2.8);
    oval(c, 0, 0, 2.5, 2.5, navy);
  }

  function mirror(c, t) {
    const glide = step(t, .07, .86);
    line(c, 21, 52, 98, 52, shadow);
    shape(c, 'M76 28 L82 50 H88 V53 H68 V50 H74 L69 28 Z', navy);
    oval(c, 71, 28, 20, 22, gold, navy, 1.9);
    oval(c, 71, 28, 16.3, 18.5, cream, navy, 1.1);
    shape(c, 'M79 17 L83 13 M79 22 L84 17', null, shadow, 1.2);
    function pennant(x, y, scale) {
      c.save(); c.translate(x, y); c.scale(scale, Math.abs(scale));
      line(c, 0, -13, 0, 15, navy, 2.2);
      shape(c, 'M0 -13 L14 -10 L9 -5 L15 -2 L0 -4 Z', brick);
      c.restore();
    }
    pennant(29 + 8 * glide, 34, 1);
    pennant(77 - 3 * glide, 29, -.82);
  }

  function jackpot(c, t) {
    const pull = Math.sin(Math.PI * step(t, .01, .51));
    oval(c, 60, 54, 32, 2, shadow);
    shape(c, 'M36 15 Q36 10 42 10 H73 Q80 10 80 17 V45 H35 Z M33 45 H82 V51 H33 Z', gold);
    shape(c, 'M38 20 H76 V37 H38 Z', navy);
    for (let i = 0; i < 3; i++) {
      const x = 40 + 12 * i;
      const roll = step(t, .08 + i * .07, .58 + i * .09);
      c.save(); c.beginPath(); c.rect(x, 22, 10, 12); c.clip();
      c.fillStyle = cream; c.fillRect(x, 22, 10, 12);
      for (let n = -1; n <= 1; n++) {
        const y = 28 + (roll * 27 % 13.5) + 13.5 * n;
        c.save(); c.translate(x + 5, y); shape(c, 'M0 -4 L3 0 L0 4 L-3 0 Z', brick, null); c.restore();
      }
      c.restore();
    }
    line(c, 45, 14.5, 69, 14.5, navy);
    line(c, 45, 41, 69, 41, navy, 2);
    line(c, 80, 39, 86, 39, navy, 2.4);
    line(c, 86, 39, 90, 19 + 12 * pull, navy, 2.4);
    oval(c, 90, 17 + 12 * pull, 3.7, 3.7, brick, navy, 1.3);
  }

  function swapCards(c, t) {
    const slide = step(t, .10, .87), lift = Math.sin(slide * Math.PI) * 9;
    shape(c, 'M29 17 Q45 4 69 10 M65 7 L70 10 L65 13 M91 45 Q77 57 53 54 M58 51 L52 54 L57 57', null, brick, 1.6);
    function card(x, y, leading) {
      c.save(); c.translate(x, y); c.rotate(leading ? -.10 : .10);
      shape(c, 'M-12 -15 H12 V15 H-12 Z', leading ? straw : cream);
      if (leading) {
        c.save(); c.translate(0, -1); c.scale(.72, .72); crown(c); c.restore();
      } else {
        shape(c, 'M-5 -8 H5 V4 L0 1 L-5 5 Z', brick);
      }
      line(c, -7, 10, 7, 10, navy, 1);
      c.restore();
    }
    card(42 + 35 * slide, 30 - lift, true);
    card(77 - 35 * slide, 34 + lift, false);
  }

  function underdog(c, t) {
    shape(c, 'M24 48 H43 V38 H62 V28 H83 V17 H94 V51 H24 Z', straw);
    shape(c, 'M43 39 H47 V50 H43 Z M62 29 H66 V50 H62 Z M83 18 H87 V50 H83 Z', gold, null);
    const climb = step(t, .04, .91);
    const x = 28 + 54 * climb, y = 44 - 27 * climb - 5.5 * Math.abs(Math.sin(climb * Math.PI * 3));
    c.save(); c.translate(x, y);
    shape(c, 'M-9 -12 H8 V2 H-9 Z', brick);
    line(c, -5, -8, -1, -4, cream, 1.3); line(c, -1, -8, -5, -4, cream, 1.3);
    shape(c, 'M1 -8 Q5 -11 6 -7 Q6 -5 2 -3 H6', null, cream, 1.2);
    c.restore();
    shape(c, 'M21 36 L30 28 L37 29', null, gold, 1.6);
  }

  function tax(c, t) {
    shape(c, 'M60 17 V26 L38 41 M60 26 L83 41', null, navy, 2);
    c.save(); c.translate(60, 14); crown(c); c.restore();
    for (const side of [-1, 1]) {
      const travel = step(t, side < 0 ? .10 : .22, side < 0 ? .76 : .90);
      const x = 60 + side * (4 + 22 * travel);
      coin(c, x, 24 + travel * 17 - Math.sin(travel * Math.PI) * 3, 5.3, side * travel * 2);
      c.save(); c.translate(60 + side * 27, 44);
      shape(c, 'M-12 -2 H12 L9 5 H-9 Z', side < 0 ? brick : navy);
      line(c, -6, 8, 6, 8, shadow); c.restore();
    }
  }

  function snipe(c, t) {
    const lock = step(t, .09, .73);
    shape(c, 'M25 22 H42 V44 H23 M29 26 H39 M29 31 H37 M29 36 H39', null, gold, 1.5);
    const x = 61 + 5 * lock;
    coin(c, x - 4, 34, 9.4, -.5 + .45 * lock);
    coin(c, x + 6, 28, 9.4, .5 - .45 * lock);
    c.save(); c.translate(61 + 5 * lock, 32); c.scale(1.22 - .22 * lock, 1.22 - .22 * lock);
    shape(c, 'M-21 -8 V-17 H-12 M12 -17 H21 V-8 M21 8 V17 H12 M-12 17 H-21 V8', null, brick, 2.4);
    line(c, -24, 0, -18, 0, navy); line(c, 18, 0, 24, 0, navy);
    c.restore();
  }

  const illustrations = {
    delay5: hourglass, steal_stealth: quietSteal, steal_loud: loudSteal,
    flip: flipBoard, flash: book, bonusQ: questionBonus, slow2x: turtle,
    lucky3: lucky, shield, timestop: stopwatch, mirror, jackpot,
    swap_leader: swapCards, underdog2x: underdog, tax_leader: tax, snipe
  };

  function ticket(c, t) {
    const travel = 1 - step(t, 0, .65);
    c.translate(60 - 13 * travel, 32 + 2 * travel);
    c.rotate(-.14 * travel);
    c.scale(1 - .16 * travel, 1 - .16 * travel);
    c.translate(-60, -32);
    shape(c, 'M13 8 H106 V26 Q100 32 106 38 V56 H13 V38 Q19 32 13 26 Z', cream, navy, 1.6);
    line(c, 20, 12, 99, 12, shadow, .9);
    line(c, 20, 52, 99, 52, shadow, .9);
    for (const y of [17, 23, 41, 47]) line(c, 101, y, 101, y + 1.5, gold, 1);
    c.translate(60, 32);
    c.scale(.78, .78);
    c.translate(-60, -32);
  }

  function draw(ctx, itemId, progress, phase) {
    if (!Object.hasOwn(illustrations, itemId)) return;
    const t = Number.isFinite(progress) ? clamp(progress) : .68;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setLineDash([]);
    if (phase === 'use') ticket(ctx, t);
    illustrations[itemId](ctx, phase === 'use' ? .1 + .85 * t : t, phase);
    ctx.restore();
  }

  // Keep the original lightweight illustrations for the hand, settings and
  // browsers without the extra canvas features used by the animated scenes.
  let pending, renderScene;
  function prepare() {
    if (pending) return pending;
    if (!window.Path2D?.prototype.roundRect || !window.DOMMatrix ||
        !window.CanvasRenderingContext2D?.prototype.roundRect) return;
    pending = import('/guide-effects.mjs?v=motion2')
      .then(module => { renderScene = module.paintMatch; })
      .catch(() => { /* The locally drawn illustrations are always available. */ });
    return pending;
  }
  function frame(ctx, event, progress) {
    const { width, height } = ctx.canvas;
    if (renderScene) {
      try {
        ctx.setTransform(width/640, 0, 0, height/360, 0, 0);
        renderScene(ctx, event, progress);
        return;
      } catch {
        // Restore clips and transforms if a browser only partially implements Path2D.
        ctx.canvas.width = width;
        renderScene = null;
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const scale = Math.min(width / 120, height / 64);
    ctx.setTransform(scale, 0, 0, scale, (width - 120*scale)/2, (height - 64*scale)/2);
    draw(ctx, event.itemId, progress, event.phase);
  }

  const thumbnails = new Map();
  function icon(itemId) {
    if (!thumbnails.has(itemId)) {
      const canvas = document.createElement('canvas');
      canvas.width = 180;
      canvas.height = 96;
      const context = canvas.getContext('2d');
      if (!context) return document.createTextNode('');
      context.scale(1.5, 1.5);
      draw(context, itemId, .68, 'activate');
      thumbnails.set(itemId, canvas.toDataURL());
    }
    const image = document.createElement('img');
    image.className = 'item-icon';
    image.alt = '';
    image.src = thumbnails.get(itemId);
    return image;
  }

  window.QuizItemArt = { draw, icon, prepare, frame };
})();
