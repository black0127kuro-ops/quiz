// Additional hand-drawn accessories for the 100 × 100 avatar canvas.
// The exported artwork is self-contained, including when several badges
// share one document. No paint servers, IDs or linked images are needed.
(() => {
  'use strict';

  const extras = Object.freeze(['魔法帽', 'ゴーグル', 'ふたば', 'サイバー', 'ベレー帽', '海賊帽', 'マフラー', '天使の輪']);
  const patterns = Object.freeze(['なし', '水玉', 'しま模様', '星空', 'チェック', '集中線']);
  const palette = rows => Object.freeze(rows.map(([name, hex]) => Object.freeze({ name, hex })));
  const colors = palette([
    ['クリーム', '#fff1ce'], ['深みどり', '#087e79'], ['ルビー', '#d73162'], ['グレープ', '#6e40c3']
  ]);

  // Main coat, shade, highlight. The first swatch stands for each
  // character's own colours. Eyes, mouth, markings and equipment stay put.
  const paints = [
    ['標準', '#ffc56d'],
    ['さんご', '#ff7c64', '#c54142', '#ffd1ac'],
    ['はちみつ', '#ffdc65', '#e09026', '#fff4ac'],
    ['若葉', '#87e77c', '#329c62', '#deffb5'],
    ['ソーダ', '#63c8ff', '#3378d9', '#c4f7ff'],
    ['ライラック', '#b69bff', '#7955b5', '#eadbff'],
    ['ピーチ', '#ffa0c8', '#d64983', '#ffdeed'],
    ['ゆき', '#f6faff', '#a1b9db', '#ffffff']
  ];
  const coats = palette(paints);
  const originals = [
    ['#ffd438', '#ffac27', '#fff797'], ['#ffc56d', '#de7328'],
    ['#f4b46d', '#9f5333', '#e19054'], ['#fffcf3', '#f4dce4'],
    ['#fffcf3', '#d9e2f4'], ['#79dc62', '#efdb88'],
    ['#e6f5ff', '#8da6e8'], ['#fe8436', null, '#ffbd64'],
    ['#27447e', null, '#6186ca'], ['#c6e6fc', '#81b9ed'],
    ['#ffad42', '#e47933'], ['#fb9540', '#ca552d'],
    ['#a3b7d5', '#7189b8'], ['#b37553', '#804433'],
    ['#6dafef', '#3d79c5'], ['#ffb4c9', '#f27797'],
    ['#55d6bd', '#249e99'], ['#f1e4ff', '#c8a0e6'],
    ['#cf765a', '#9b473e'], ['#ff705f', '#d5354a'],
    ['#8990f3', '#4c53bd'], ['#eaf3ff', '#91b4e8'],
    ['#ffca33', '#f18d27'], ['#6cdbc9', '#2e9ba0']
  ];
  function colorize(svgString, faceIndex, coatIndex) {
    const original = originals[faceIndex];
    const paint = paints[coatIndex];
    if (!original || !paint || !coatIndex) return svgString;
    return svgString.replace(/(fill|stroke)="(#[0-9a-f]{6})"/gi, (raw, attribute, hex) => {
      const slot = original.indexOf(hex.toLowerCase());
      return slot < 0 ? raw : attribute + '="' + paint[slot + 1] + '"';
    });
  }

  const ink = '#101d49', white = '#fff', gold = '#ffcc36';
  const shape = (d, fill, width = 2.7) => `<path d="${d}" fill="${fill}" stroke-width="${width}"/>`;
  const flat = (d, fill) => `<path d="${d}" fill="${fill}" stroke="none"/>`;
  const line = (d, stroke, width) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}"/>`;
  const oval = (x, y, rx, ry, fill, width = 0) =>
    `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" stroke-width="${width}"/>`;
  const move = (s, transform) => '<g transform="' + transform + '">' + s + '</g>';
  const pair = s => s + move(s, 'translate(100) scale(-1 1)');
  const spark = 'M0-7Q1-1 6 0Q1 1 0 7Q-1 1-6 0Q-1-1 0-7Z';

  // Keep every stroke inside the background disc. Chord endpoints account
  // for the stripe thickness, so no clipping masks are needed for export.
  const round = n => Math.round(n * 10) / 10;
  const point = (angle, radius) => {
    const a = Math.PI * angle / 180;
    return [round(50 + Math.cos(a) * radius), round(50 + Math.sin(a) * radius)];
  };
  const polar = (angle, radius) => point(angle, radius).join(' ');
  function dot(angle, distance, r) {
    const [x, y] = point(angle, distance);
    return `<circle cx="${x}" cy="${y}" r="${r}"/>`;
  }
  let dots = '', rays = '', stars = '';
  for (let i = 0; i < 20; i++) {
    const a = i * 18;
    dots += dot(a, 44, i % 2 ? 2.2 : 3.4);
    rays += 'M' + polar(a - 4, 49) + 'A49 49 0 0 1 ' + polar(a + 4, 49) + 'L' + polar(a, 12) + 'Z';
  }
  for (let i = 0; i < 12; i++) {
    const a = i * 30 + 9;
    stars += move('<path d="' + spark + '"/>', 'translate(' + polar(a, 42) + ') scale(' + (i % 2 ? .58 : .99) + ')');
    stars += dot(a + 15, 45, 1.5);
    dots += dot(a, 29, 3.2);
  }
  // Complete the centre of each pattern for the background picker.
  // It is normally hidden behind the character.
  for (let i = 0; i < 6; i++) {
    dots += dot(i * 60 - 5, 15, 3.2);
    stars += dot(i * 60 - 5, 23, 2);
  }
  dots += dot(0, 0, 3.2);
  stars += move('<path d="' + spark + '"/>', 'translate(50 50) scale(2.2)');
  function stripes(width) {
    let d = '';
    for (let x = -42; x <= 42; x += 14) {
      const reach = round(Math.sqrt(49 * 49 - (Math.abs(x) + width / 2) ** 2));
      d += 'M' + (50 + x) + ' ' + round(50 - reach) + 'V' + round(50 + reach);
    }
    return '<path d="' + d + '" fill="none" stroke="currentColor" stroke-width="' + width + '" stroke-linecap="butt"/>';
  }
  const check = stripes(7);
  const designs = [
    '',
    dots,
    move(stripes(6), 'rotate(35 50 50)'),
    stars,
    '<g stroke-opacity=".21">' + check + move(check, 'rotate(90 50 50)') + '</g>',
    '<path d="' + rays + '"/>'
  ];
  function pattern(colorIndex, patternIndex) {
    const design = designs[patternIndex];
    if (!design) return '';
    const color = colorIndex === 8 ? '#e3833d' : white;
    const opacity = [0, .54, .34, .84, 1, .48][patternIndex];
    return `<g fill="${color}" color="${color}" stroke="none" opacity="${opacity}">${design}</g>`;
  }

  // A crooked brim, a rolled tip and a little crescent brooch.
  const magic = shape('M30 26Q31 12 45 7Q55 3 65 9L71 15Q72 18 68 17L59 14Q65 21 67 26Z', '#7850da', 3)
    + flat('M33 22Q42 5 59 10Q46 11 46 22Z', '#c59aff')
    + shape('M30 21Q49 15 66 20L68 26H29Z', '#ff9b36', 2)
    + shape('M19 30Q22 25 49 24Q76 23 82 30Q86 36 69 34Q44 31 27 36Q13 38 19 30Z', '#5436aa', 3)
    + line('M25 30Q33 27 43 28', '#b69aff', 2.4)
    + shape('M56 12Q47 15 53 23Q58 29 65 23Q60 34 50 29Q42 25 45 17Q48 10 56 12Z', gold, 2.1);

  // Two glass lenses, with a brass rim and a reflected streak on each.
  const strap = pair(line('M31 22Q18 24 15 42', ink, 8) + line('M31 22Q18 24 15 42', '#bc5a32', 3.4));
  const goggles = line('M41 24Q50 19 59 24', ink, 7)
    + line('M41 24Q50 19 59 24', '#ea873b', 2.6)
    + pair(oval(35, 22, 13, 12.5, '#ff9b43', 2.8)
      + oval(35, 22, 9, 8.6, '#2d6dd0', 2)
      + flat('M27 22Q27 14 36 14L42 17Q40 23 29 26Z', '#4cdeff')
      + line('M30 22L35 17M35 23L39 19', white, 2.2));

  // Uneven leaves keep the little sprout readable as a silhouette.
  const sprout = line('M50 28Q51 20 55 16', ink, 6) + line('M50 28Q51 20 55 16', '#61ce65', 2.3)
    + shape('M50 21Q50 4 71 9Q70 26 50 21Z', '#40d280')
    + line('M54 19L63 14', '#d0ff83', 2.7)
    + shape('M50 23Q35 31 27 14Q45 9 50 23Z', '#9de246')
    + line('M34 17Q39 17 43 20', '#f3ffab', 2.6);

  // Mechanical fins sit behind the ears. Only the small transducers
  // overlap the face, leaving room for raised eyes and long whiskers.
  const fins = pair(shape('M18 56L8 34L14 37L13 23L29 40L31 59Z', '#408afa', 2.8)
    + flat('M16 30L25 41L19 46Z', '#84fff6'));
  const cyber = pair(shape('M10 43L17 40L22 44V58L18 64H11L6 57V48Z', '#294ea2', 2.7)
    + flat('M8 47L16 43L20 46V49L13 46L8 51Z', '#77f7ff')
    + shape('M15 47L20 50L17 59L12 59L9 52Z', '#27e2e8', 1.8)
    + line('M13 52L15 51', white, 2));

  const beret = line('M42 14L39 8', ink, 5.4)
    + shape('M30 27Q48 21 69 24L71 32Q49 30 29 35Z', '#82233f')
    + shape('M24 31Q16 30 21 22Q27 11 46 10Q66 7 77 20Q84 30 71 29Q52 25 24 31Z', '#ff4f63', 3)
    + flat('M26 29Q64 24 70 16Q77 21 76 26Q48 23 26 29Z', '#cd3154')
    + line('M28 22Q33 16 45 15', '#ffb3a1', 3)
    + shape('M62 16L68 20L64 26L58 22Z', '#ffd243', 1.8);

  const pirate = shape('M29 23Q50 -5 71 23L81 19Q81 29 74 35Q50 29 26 35Q19 29 19 19Z', '#263961', 3)
    + line('M23 25L30 28Q50 5 70 28L77 25', '#6078a6', 2.5)
    + line('M26 31Q50 26 74 31', '#ffbe40', 3.1)
    + line('M50 18V28M45 21H55M42 24Q50 34 58 24M42 24V27M58 24V27', white, 2.7)
    + oval(50, 16, 3.2, 3.2, white) + oval(50, 16, 1.15, 1.15, '#263961');

  const tails = shape('M55 83Q72 84 89 70L85 78L87 79Q77 89 60 89Z', '#ed324b')
    + line('M76 80L79 84', '#ffdb59', 2.8);
  const scarf = shape('M27 77Q49 87 73 77L71 87Q49 96 29 87Z', '#ed324b', 2.8)
    + line('M34 82Q45 86 57 85', '#ff9087', 2.4)
    + shape('M56 82L64 80L69 92L64 91L61 95Z', '#ff594b', 2.3)
    + shape('M57 80Q62 77 66 80L68 86L59 88Z', '#ffa530', 2.2);

  const wings = pair(shape('M20 64Q4 61 7 56L11 55Q1 50 7 47L10 47Q4 40 8 33Q18 41 27 42Z', white, 2.5)
    + line('M11 43L20 48M10 51L18 55M11 59L20 61', '#a9d2ff', 2.6));
  function halo(d) {
    return line(d, ink, 7.5) + line(d, gold, 3.7);
  }
  const haloTop = halo('M29 14C29 6 71 6 71 14');
  const haloBottom = halo('M29 14C29 22 71 22 71 14') + line('M36 18L43 19', '#fff9b1', 2.4);

  function extra(faceIndex, extraIndex) {
    const frog = faceIndex === 5;
    // Fit the frog's raised eyes, the owl's eye rings and tall robot masks.
    const high = [0, 13, 21, 22].includes(faceIndex);
    const hat = front => frog ? move(front, 'translate(10 -1) scale(.8)')
      : high ? move(front, 'translate(3 -1) scale(.94)') : front;
    switch (extraIndex) {
      case 8: return { back: '', front: hat(magic) };
      case 9: return { back: strap, front: hat(goggles) };
      case 10: {
        const plant = frog || faceIndex === 3 ? move(sprout, 'translate(0 4)')
          : faceIndex === 21 ? move(sprout, 'translate(10 -1) scale(.8)') : sprout;
        return { back: '', front: plant };
      }
      case 11: return { back: fins, front: cyber };
      case 12: return { back: '', front: hat(beret) };
      case 13: return { back: '', front: hat(pirate) };
      case 14: return { back: tails, front: scarf };
      case 15: return { back: wings + haloTop, front: haloBottom };
      default: return { back: '', front: '' };
    }
  }

  const details = Object.freeze({ extras, colors, coats, patterns, colorize, pattern, extra });
  if (typeof window !== 'undefined') window.QuizAvatarDetails = details;
  if (typeof module !== 'undefined' && module.exports) module.exports = details;
})();
