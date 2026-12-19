/* Original 100-unit badge artwork. Paths carry their own colours so the same
   SVG works in the roster, in the editor and as a standalone export. */
(() => {
  'use strict';
  const faces = Object.freeze(['ひよこ','ねこ','いぬ','うさぎ','パンダ','カエル','ロボット','きつね','ペンギン','アザラシ']);
  const expressions = Object.freeze(['にっこり','大笑い','ウインク','びっくり','真剣','おやすみ']);
  const extras = Object.freeze(['なし','王冠','リボン','野球帽','星のピン','博士帽','ヘッドホン','蝶ネクタイ']);
  const colors = Object.freeze([
    ['空色','#77d6ff'], ['桜色','#ffafcc'], ['レモン','#ffe073'], ['ミント','#66e3bc'],
    ['すみれ','#beabff'], ['夕やけ','#ffa16f'], ['ブルー','#648ff8'], ['紺','#334880']
  ].map(([name, hex]) => Object.freeze({ name, hex })));

  const ink = '#101d49', white = '#fff', milk = '#fffcf3', rose = '#ff8891', sun = '#ffd438';
  const solid = (d, color) => `<path stroke="none" fill="${color}" d="${d}"/>`;
  const shape = (d, color, width = 3.1) => `<path fill="${color}" stroke-width="${width}" d="${d}"/>`;
  const line = (d, color, width) => `<path fill="none" stroke="${color}" stroke-width="${width}" d="${d}"/>`;
  const oval = (x,y,rx,ry,color,w=0) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${color}" stroke-width="${w}"/>`;
  const pair = s => s + '<g transform="translate(100) scale(-1 1)">' + s + '</g>';
  const cheeks = (color=rose) => line('M22 62l6 1m44 0 6-1', color, 4.5);
  const sheen = (d,color=white) => line(d,color,3);
  const whiskers = line('M20 60 9 58m12 7-10 3m69-8 11-2M79 65l10 3',ink,2.4);
  const nose = color => solid('M45 60Q45 57 50 57T55 60Q50 68 45 60',color);
  const roundHead = 'M15 57Q16 24 50 24T85 57Q88 85 50 85T15 57Z';

  // The tuft, glossy eyes, tangerine bill and cheek marks echo the studio host.
  const chickMarks = solid('M16 59Q24 74 50 74T84 59Q83 83 50 83T16 59','#ffac27')
    + sheen('M23 44Q26 36 36 33','#fff797')
    + line('M22 61l-2 3m7-2-2 3m48-3 2 3m3-4 2 3','#f47a45',2.9);
  const chick = shape('M14 58Q14 31 39 26Q26 14 33 12Q38 10 46 19Q43 7 50 7Q56 7 55 19Q62 11 67 15Q71 20 61 25Q86 31 86 58Q87 85 50 85Q13 85 14 58Z',sun) + chickMarks;
  const chickUnderHat = shape(roundHead,sun) + chickMarks;
  const cat = shape('M15 56Q15 49 19 42L19 22Q19 15 25 18L40 28Q50 25 60 28L75 18Q81 15 81 22V42Q85 48 85 56Q88 84 50 84T15 56Z','#ffc56d')
    + solid('M23 38V23L35 31Q28 32 23 38M77 38V23L65 31Q72 32 77 38',rose)
    + solid('M16 59Q26 68 38 61Q51 53 62 61Q75 68 84 59Q82 83 50 83T16 59',milk)
    + solid('M37 31L43 29L43 37Q40 40 37 31M46 28H54Q50 48 46 28M57 29L63 31Q60 40 57 37Z','#de7328')
    + cheeks() + whiskers + nose('#b34543');
  const dog = shape(roundHead,'#f4b46d')
    + solid('M43 26Q51 37 41 52Q19 58 25 73Q35 85 53 83Q74 82 76 69Q76 59 60 53Q49 48 57 26Z',milk)
    + pair(shape('M31 30Q18 25 11 44Q5 64 16 64Q22 65 23 53Z','#9f5333')
      + sheen('M14 48Q16 40 21 37','#e19054'))
    + cheeks('#f28d68') + nose(ink);
  const bunnyHead = shape('M16 59Q16 31 50 31T84 59Q86 85 50 85T16 59Z',milk)
    + solid('M18 63Q26 78 51 77Q77 77 82 63Q81 83 50 83T18 63','#f4dce4')
    + cheeks() + nose('#de526c');
  const bunny = pair(shape('M32 42Q16 12 31 10Q43 8 46 37Z',milk)
      + solid('M34 35Q25 15 32 16Q37 16 41 34Z','#ff9ba9')) + bunnyHead;
  const bunnyUnderHat = pair(shape('M25 46Q7 25 21 18Q30 15 40 36Z',milk)
      + solid('M26 39Q16 24 22 23Q27 21 34 35Z','#ff9ba9')) + bunnyHead;
  const panda = pair(oval(26,29,12,12,'#283564',3) + sheen('M20 26q2-4 7-4','#6677a4'))
    + shape('M14 58Q15 23 50 23T86 58Q86 84 50 84T14 58Z',milk)
    + solid('M16 60Q26 77 51 76Q75 76 84 60Q82 82 50 82T16 60','#d9e2f4')
    + pair(solid('M22 55Q23 38 37 38Q49 38 46 51Q44 63 32 64Q22 64 22 55','#293669'))
    + cheeks() + nose(ink);
  const frog = shape('M13 57Q13 48 18 43Q16 23 32 23Q42 23 46 32Q50 31 54 32Q58 23 68 23Q84 23 82 43Q87 48 87 57Q88 83 50 83Q12 83 13 57Z','#79dc62')
    + solid('M16 61Q28 53 50 56Q72 53 84 61Q82 81 50 81T16 61','#fff8bd')
    + solid('M18 68Q29 77 50 76Q73 76 82 68Q76 81 50 81T18 68','#efdb88')
    + line('M46 53h.1m8 0h.1','#25613a',3) + cheeks('#ff9a62');
  const robot = shape('M21 45H12Q8 45 8 50V60Q8 65 12 65H21M79 45H88Q92 45 92 50V60Q92 65 88 65H79','#4360d8')
    + shape('M15 45Q15 25 35 25H65Q85 25 85 45V63Q85 82 66 82H34Q15 82 15 63Z','#e6f5ff')
    + solid('M17 62Q22 73 36 73H64Q78 73 83 62Q83 80 66 80H34Q17 80 17 62','#8da6e8')
    + shape('M21 49Q21 37 33 37H67Q79 37 79 49V58Q79 70 67 70H33Q21 70 21 58Z','#172957',2.5)
    + line('M30 42h26','#40578b',2.6) + line('M26 60h3m42 0h3','#ff8c83',3.4)
    + line('M47 76h6','#304d9a',2.7);
  const fox = shape('M12 57L18 44Q13 26 21 17Q24 14 40 28Q50 25 60 28Q76 14 79 17Q87 26 82 44L88 57L83 58L87 64Q75 80 50 86Q25 80 13 64L17 58Z','#fe8436')
    + solid('M20 38Q18 29 22 21L34 31Q26 31 20 38M80 38Q82 29 78 21L66 31Q74 31 80 38','#77373b')
    + solid('M20 50Q40 54 50 61Q60 54 80 50L85 56L80 57L85 64Q72 79 50 84Q28 79 15 64L20 57L15 56Z',milk)
    + sheen('M37 34l6-2','#ffbd64') + cheeks() + nose(ink);
  const penguin = shape('M14 60Q14 29 40 23Q49 21 46 16Q58 15 58 23Q85 27 86 60Q86 86 50 86T14 60Z','#27447e')
    + solid('M20 58Q24 22 50 40Q76 22 80 58Q83 81 50 81T20 58',milk)
    + solid('M21 64Q31 76 50 76T79 64Q78 81 50 81T21 64','#cce6fa')
    + sheen('M27 37Q30 32 38 30','#6186ca') + cheeks();
  const seal = shape('M13 60Q16 25 50 25T87 60Q87 85 50 85T13 60Z','#c6e6fc')
    + solid('M15 61Q24 76 50 76Q77 76 85 61Q83 83 50 83T15 61','#81b9ed')
    + solid('M50 55Q69 52 69 66Q69 79 50 78Q31 79 31 66Q31 52 50 55',milk)
    + sheen('M26 42Q29 36 36 34') + whiskers + cheeks() + nose(ink)
    + line('M35 64h.1m3-3h.1m24 0h.1m3 3h.1','#6881ad',1.9);
  const heads = [chick,cat,dog,bunny,panda,frog,robot,fox,penguin,seal];

  // Keep all expression marks on the face, even on the frog's raised eyes.
  function eye(face, mood, left) {
    const panda = face === 4, frog = face === 5, robot = face === 6;
    const frame = face === 0 || frog;
    const color = robot ? '#65faff' : panda ? white : ink;
    const shut = mood === 1 || mood === 5 || (mood === 2 && left);
    if (shut) {
      const curve = mood === 1 ? 'M-7 2Q0-9 7 2' : mood === 5 ? 'M-7-1Q0 6 7-1' : 'M-7-5 6 1-7 5';
      return line(curve,color,3.9);
    }
    const wide = mood === 3;
    const framed = frame || wide;
    let s = '';
    if (framed) s += oval(0,0,wide?10:9,frog?10:11,white,2.3);
    if (robot && !wide) s += oval(0,0,4.6,7,color) + oval(-1,-3,1.6,2,white);
    else {
      if (panda && !wide) s += oval(0,0,7.6,8.6,white);
      const r = wide ? 3.8 : frame || panda ? 5.2 : 5.9;
      s += oval(0,wide?0:1,r,wide?4.7:7.3,ink)
        + oval(-1.3,-2.3,wide?1.2:2,wide?1.2:2,white);
    }
    if (mood === 4) {
      const brow = left ? 'M-8-9 7-4' : 'M8-9-7-4';
      s += line(brow,frame?ink:color,3.8);
    }
    return s;
  }
  function mouth(face, mood) {
    if (face === 6) {
      const screen = ['M44 62Q50 68 56 62','M42 61Q50 70 58 61Z','M46 64Q54 65 57 60',
        'M47 63a3 3 0 1 0 6 0a3 3 0 1 0-6 0','M44 64h12','M47 63h6'];
      return line(screen[mood],'#83fffa',2.8);
    }
    const bird = face === 0 || face === 8;
    const frog = face === 5;
    const open = mood === 1 || mood === 2;
    if (bird) {
      const lower = mood === 3 ? oval(50,67,6.5,9,'#75213a',2.6)
        : open || mood === 0
          ? shape(open?'M38 62Q49 91 62 62Z':'M40 62Q49 84 60 62Z','#711e34',2.5)
            + solid(open?'M44 71Q50 66 56 71Q50 78 44 71':'M46 69Q50 66 54 69Q50 74 46 69','#ff8280')
          : '';
      return lower + shape('M37 62Q49 52 63 62Q53 69 37 62Z','#ff8729',2.5)
        + line('M46 60l5-1','#ffda75',2);
    }
    if (mood === 3) return oval(50,69,4.7,6,'#6f2641',2.6);
    if (mood === 1) return shape('M40 65Q50 67 60 65Q59 76 50 76T40 65Z','#76273c',2.3)
      + solid('M44 73Q50 68 56 73Q50 77 44 73','#ff8480');
    if (mood === 4) return line('M43 69Q50 65 57 69',ink,2.8);
    if (mood === 5) return line('M46 67q4 3 8 0',ink,2.6);
    if (mood === 2) return line('M42 66Q50 75 59 63',ink,3);
    return line(frog?'M36 63Q50 75 64 63':'M42 65Q45 71 50 65Q55 71 58 65M50 65V62',ink,2.7);
  }
  function features(face, mood) {
    const x = face === 5 ? 32 : face === 4 ? 34 : face === 2 ? 37 : 36;
    const y = face === 5 ? 41 : face === 0 ? 48 : face === 3 ? 52 : 50;
    return `<g transform="translate(${x} ${y})">${eye(face,mood,true)}</g>`
      + `<g transform="translate(${100-x} ${y})">${eye(face,mood,false)}</g>`
      + mouth(face,mood);
  }

  const crown = shape('M31 14L42 20L50 7L58 20L69 14L65 30Q50 27 35 30Z','#ffbd21',2.7)
    + solid('M34 18L42 23L50 10L58 23L66 18L64 24Q50 20 36 25Z','#fff38a')
    + shape('M34 27Q50 24 66 27V32Q50 30 34 32Z',sun,2.2)
    + shape('M50 17 54 22 50 27 46 22Z','#fa4248',1.9);
  const ribbon = shape('M68 24Q76 14 80 19Q85 24 82 33Q80 38 68 30Q53 34 55 27Q55 17 61 17Q65 17 68 24Z','#f64765',2.7)
    + line('M61 21l3 3m11-1 2-1','#ffabb1',2.6)
    + shape('M66 23L72 24L71 32L64 30Z','#ff8293',2.2);
  const cap = shape('M25 31Q27 9 49 10Q72 11 73 31Q48 26 25 31Z','#3e62ea',3)
    + solid('M49 12Q60 13 62 28L39 27Q40 13 49 12',white)
    + solid('M51 14L44 21H49L47 26L56 19H51L54 14Z','#fc5235')
    + oval(49,10,4,2.3,'#ff513e',2)
    + shape('M26 31Q50 23 74 29Q88 33 79 37Q62 33 49 35Q37 36 26 31Z','#294ac1',2.7)
    + line('M38 31Q56 28 69 31','#81bcff',2.3);
  const star = shape('M69 14L74 23L84 25L77 33L78 43L68 38L58 42L60 32L53 24L64 23Z','#ffd22e',2.8)
    + solid('M56 26L66 25L69 18L71 27L62 32Z','#fff69e')
    + line('M74 36l-4-2','#f28d27',3);
  const mortarboard = shape('M32 21H68V33Q50 29 32 33Z','#23376d',2.7)
    + shape('M19 21L50 8L81 21L50 30Z','#4765ad',2.7)
    + line('M29 20l20-8','#93caff',2.2)
    + line('M51 20l23 4v10',ink,5)
    + line('M51 20l23 4v10',sun,2.5)
    + shape('M74 30Q70 31 70 39Q74 42 78 39Q78 31 74 30Z',sun,2);
  const band = line('M13 52Q13 16 50 16Q87 16 87 52',ink,8)
    + line('M13 52Q13 16 50 16Q87 16 87 52','#6489ec',3.2);
  const headset = pair(shape('M15 42Q23 42 23 50V60Q23 67 15 67Q7 67 7 59V50Q7 42 15 42Z','#456af2',2.8)
      + line('M10 51q0-5 5-5','#98e7ff',2.2)
      + solid('M17 48L10 56H14L13 62L20 53H16Z',sun))
    + line('M15 67Q18 76 33 75',ink,3)
    + oval(34,75,5,3,'#4b649d',2.2);
  const bowtie = shape('M50 82Q32 73 33 82V89Q33 94 50 87Q67 94 67 89V82Q68 73 50 82Z','#f53d38',2.7)
    + line('M37 82l6 2m14 0 6-2','#ffb38e',2.6) + oval(50,85,5,5,'#ff9b38',2.4);
  const hats = ['',crown,ribbon,cap,star,mortarboard,headset,bowtie];
  const antenna = line('M50 26V16',ink,3.8) + oval(50,15,5.4,5.4,'#ff5942',2.6) + oval(48,13,1.6,1.6,white);

  const valid = code => typeof code === 'string' && code.length === 4 && /^[0-9][0-5][0-7][0-7]$/.test(code);
  function svg(code) {
    if (!valid(code)) return '';
    const [face, mood, extra, color] = [...code].map(Number);
    const capped = extra === 1 || extra === 3 || extra === 5;
    const back = extra === 6 ? band : face === 6 && !capped ? antenna : '';
    const head = capped && face === 0 ? chickUnderHat :
      face === 3 && (extra === 3 || extra === 5) ? bunnyUnderHat : heads[face];
    const fit = face === 5 && extra === 4 ? 'translate(14 -3) scale(.78)' :
      face === 5 && extra === 5 ? 'translate(5 -4) scale(.9)' :
      face === 5 && extra === 1 ? 'translate(0 -3)' :
      face === 5 && (extra === 2 || extra === 3) ? 'translate(0 -6)' :
      extra === 4 ? 'translate(4 -4) scale(.94)' :
      face === 0 && extra === 5 ? 'translate(0 -3)' : '';
    const front = fit ? `<g transform="${fit}">${hats[extra]}</g>` : hats[extra];
    return '<svg class="quiz-avatar" viewBox="0 0 100 100" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" focusable="false">'
      + `<circle cx="50" cy="50" r="49.5" fill="${colors[color].hex}"/>`
      + '<path d="M3 35A49.5 49.5 0 0 1 89 20Q41-4 3 35" fill="#fff" opacity=".25"/>'
      + '<path d="M4 68Q50 105 96 68A49.5 49.5 0 0 1 4 68" fill="#172452" opacity=".16"/>'
      + `<g stroke="${ink}" stroke-linecap="round" stroke-linejoin="round">`
      + back + head + features(face,mood) + front + '</g></svg>';
  }

  const art = Object.freeze({ faces, expressions, extras, colors, valid, svg });
  if (typeof window !== 'undefined') window.QuizAvatarArt = art;
  if (typeof module !== 'undefined' && module.exports) module.exports = art;
})();
