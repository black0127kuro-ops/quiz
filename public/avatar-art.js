/* Original 100-unit badge artwork. Paths carry their own colours so the same
   SVG works in the roster, in the editor and as a standalone export. */
(() => {
  'use strict';
  const details = typeof window === 'undefined' ? require('./avatar-details') : window.QuizAvatarDetails;
  // A failed asset request must not prevent the room from showing initials.
  if (!details) return;
  const faces = Object.freeze([
    'ひよこ','ねこ','いぬ','うさぎ','パンダ','カエル','ロボット','きつね','ペンギン','アザラシ',
    'トラ','ライオン','コアラ','フクロウ','サメ','ウーパー','ドラゴン','ユニコーン','トリケラ',
    'タコ','メカねこ','ロケットロボ','潜水ロボ','プロペラロボ'
  ]);
  const expressions = Object.freeze(['にっこり','大笑い','ウインク','びっくり','真剣','おやすみ','うるうる','きらきら','ハート','にやり']);
  const extras = Object.freeze(['なし','王冠','リボン','野球帽','星のピン','博士帽','ヘッドホン','蝶ネクタイ',...details.extras]);
  const colors = Object.freeze([
    ['空色','#77d6ff'], ['桜色','#ffafcc'], ['レモン','#ffe073'], ['ミント','#66e3bc'],
    ['すみれ','#beabff'], ['夕やけ','#ffa16f'], ['ブルー','#648ff8'], ['紺','#334880']
  ].map(([name, hex]) => Object.freeze({ name, hex })).concat(details.colors));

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
  const tiger = pair(oval(26,28,11.5,11.5,'#ffad42',3) + oval(26,28,6.5,6.5,'#793c3b'))
    + shape(roundHead,'#ffad42')
    + solid('M17 59Q50 88 83 59Q80 83 50 83T17 59','#e47933')
    + solid('M40 27L44 26L42 36L37 28M46 26H54L50 40ZM56 26L63 28L58 36ZM18 43L29 48L16 49ZM16 53L28 55L16 60ZM82 43L71 48L84 49ZM84 53L72 55L84 60Z',ink)
    + solid('M50 57C25 49 26 80 50 78C74 80 75 49 50 57',milk)
    + cheeks('#f96a47') + nose(ink);
  const lion = shape('M50 14Q63 5 70 21Q88 18 86 37Q100 48 89 59Q94 75 77 78Q72 94 58 87Q49 98 39 87Q23 94 20 76Q4 73 11 58Q-1 45 15 35Q13 16 31 21Q37 6 50 14Z','#fb9540')
    + solid('M13 54Q48 90 87 54Q92 73 75 75Q70 91 58 84Q50 95 39 84Q25 91 22 74Q8 71 13 54','#ca552d')
    + pair(oval(27,37,8,8,'#ffce5c',2.5) + oval(27,37,4,4,'#c8773c'))
    + shape('M21 57Q22 29 50 29T79 57Q79 78 50 78T21 57Z','#ffce5c',2.7)
    + solid('M50 56Q28 53 34 69Q39 78 50 75Q65 79 67 64Q63 52 50 56',milk)
    + line('M30 27l4 2m4-9 2 4','#ffcf78',3) + cheeks('#fe8356') + nose('#743944');
  const koala = pair(shape('M30 30Q24 18 14 25L15 28Q5 28 7 40L10 39Q4 50 20 55L31 52Z','#a3b7d5')
      + oval(21,39,9.5,10,'#ffabb1') + line('M12 34l4-4',white,2.6))
    + shape('M18 58Q16 25 50 25T82 58Q87 84 50 84T18 58Z','#a3b7d5')
    + solid('M19 61Q24 75 50 75T81 61Q81 82 50 82T19 61','#7189b8')
    + solid('M50 54Q29 57 36 76Q50 83 64 76Q71 57 50 54',milk)
    + cheeks() + oval(50,55,6.3,8.5,ink) + oval(48,51.5,2,2.7,'#7587a8');
  const owl = shape('M15 50Q21 37 18 20Q32 20 39 27Q50 23 61 27Q68 20 82 20Q79 37 85 50Q90 85 50 85T15 50Z','#b37553')
    + solid('M17 54Q19 72 50 73T83 54Q87 83 50 83T17 54','#804433')
    + solid('M50 43Q36 31 20 31Q33 17 50 36Q67 17 80 31Q64 31 50 43','#ffc36c')
    + solid('M33 60Q33 79 50 79T67 60Z','#ffe6a7')
    + pair(oval(34,50,15.5,15.5,milk,2.6))
    + line('M30 70l4 3 3-2m26 0 3 2 4-3','#ffc36c',2.3);
  const shark = shape('M15 57Q16 32 40 26Q49 14 67 12Q59 21 61 27Q84 32 85 57Q99 65 89 73L79 68Q72 84 50 84Q28 84 21 68L11 73Q1 65 15 57Z','#6dafef')
    + solid('M11 69L20 59Q50 77 80 59L89 69L79 66Q69 82 50 82T21 66Z','#3d79c5')
    + solid('M20 63Q50 48 80 63Q71 82 50 82T20 63',milk)
    + line('M18 51l2 5m2-6 2 5m52 0 2-5m2 6 2-5','#265492',2.3)
    + line('M46 59l1 1m6 0 1-1',ink,2) + sheen('M29 38Q33 34 39 33','#d4f5ff');
  const axolotl = pair(shape('M28 39Q17 20 11 28Q8 32 19 43Q5 37 5 46Q5 52 18 53Q4 59 10 66Q16 70 28 60Z','#fa6689',2.7)
      + line('M16 31l4 6m-10 9 7 1m-4 15 5-3','#ffbec6',2.5))
    + shape('M18 56Q18 27 50 27T82 56Q84 82 50 82T18 56Z','#ffb4c9')
    + solid('M20 58Q23 72 50 72T80 58Q81 80 50 80T20 58','#f27797')
    + line('M43 37h.2M50 34h.2M57 37h.2','#e75a7e',3.6)
    + sheen('M29 40l5-4') + cheeks('#ef5d72');
  const dragon = pair(shape('M26 29Q25 20 31 13Q32 22 41 24L35 34Z',sun,2.6)
      + shape('M23 39L10 32L14 47L6 50L16 60L12 68L28 65Z','#ffc04f',2.9))
    + shape('M17 57Q16 25 42 26L50 17L58 26Q84 25 83 57Q87 85 50 85T17 57Z','#55d6bd')
    + solid('M19 57Q26 76 50 75T81 57Q84 83 50 83T19 57M40 30L50 34L60 30L50 41Z','#249e99')
    + shape('M29 68Q29 55 50 55T71 68Q71 80 50 80T29 68Z','#fff4bb',2.3)
    + line('M44 59v2m12-2v2',ink,2.3) + cheeks('#f69a5e');
  const unicorn = shape('M17 50Q9 30 22 18Q31 18 39 30H61Q69 18 78 18Q91 30 83 50L80 69Q92 72 85 63Q97 67 86 76Q78 83 65 79L29 80Q5 77 13 61Z','#bf6fdf')
    + shape('M21 57Q14 40 21 21Q29 22 39 29Q50 25 61 29Q71 22 79 21Q86 40 79 57Q85 85 50 85T21 57Z','#f1e4ff')
    + solid('M22 26L32 31L23 40ZM78 26L68 31L77 40ZM22 62Q26 76 50 76T78 62Q78 83 50 83T22 62','#c8a0e6')
    + shape('M29 37Q42 15 66 27Q79 33 68 40Q61 39 59 33Q48 42 38 38L44 34Z','#ff7ba9',2.5)
    + line('M43 60v.5m14-.5v.5','#ac6692',2.7) + cheeks();
  const horn = shape('M43 30L50 7L57 30Q50 34 43 30Z','#ffe176',2.6)
    + line('M47 21l5-3m-7 9 9-4','#ea8e22',2.3);
  const triceratops = shape('M14 59Q1 49 12 38Q8 24 24 24Q31 10 42 19Q50 9 58 19Q69 10 76 24Q92 24 88 38Q99 49 86 59Q92 74 76 77H24Q8 74 14 59Z','#cf765a')
    + solid('M12 43Q50 8 88 43Q72 72 50 73T12 43','#9b473e')
    + shape('M20 56Q21 32 50 32T80 56Q91 84 50 84T20 56Z','#cf765a')
    + pair(shape('M26 45Q18 40 20 24L36 40Z',milk,2.6))
    + solid('M25 66Q50 52 75 66Q71 82 50 82T25 66','#ffcb89')
    + shape('M44 60L50 48L56 60Q50 63 44 60Z',milk,2.2) + cheeks('#ffaf85');
  const octopus = shape('M21 55Q12 20 50 20T79 55L77 64Q87 72 88 58Q99 57 92 71Q88 80 78 75Q71 90 60 81Q50 94 40 81Q29 90 22 75Q12 80 8 71Q1 57 12 58Q13 72 23 64Z','#ff705f')
    + solid('M22 69Q50 79 78 69Q75 84 61 78Q50 91 39 78Q25 84 22 69','#d5354a')
    + line('M18 73h.2m13 6h.2m38 0h.2m13-6h.2','#ffb69d',3.6)
    + oval(50,66,12,10,'#ffaf81') + cheeks('#ffbc9d') + sheen('M28 35Q30 30 39 28','#ffd1b6');

  // Shared glass and indicator lights, with separate chassis silhouettes.
  const glass = shape('M22 51Q22 37 35 37H65Q78 37 78 51V57Q78 70 65 70H35Q22 70 22 57Z','#182959',2.7)
    + line('M30 42h19','#415a97',2.5);
  const mechaCat = shape('M16 40L19 19L41 29H59L81 19L84 40L90 51L84 70L65 81H35L16 70L10 51Z','#8990f3')
    + solid('M22 26L32 32L21 39ZM78 26L68 32L79 39ZM14 50L24 69H76L86 50L83 69L65 79H35L17 69Z','#4c53bd')
    + glass + line('M8 57l13 2m-12 6 12-1m58-5 13-2m-13 7 12 1',ink,2.7)
    + solid('M45 31H55L50 36Z','#8ffcf2');
  const rocket = shape('M21 43L10 58L11 72L32 68H68L89 72L90 58L79 43Z','#fa5746')
    + shape('M32 71H68L64 81H36Z','#334576',2.8)
    + shape('M39 81Q40 89 50 94Q60 89 61 81Z','#ff8833',2.5)
    + solid('M45 82Q50 96 55 82','#ffed73')
    + shape('M19 61Q19 26 50 13Q81 26 81 61L69 75H31Z','#eaf3ff')
    + solid('M21 59Q50 73 79 59L68 73H32Z','#91b4e8')
    + shape('M32 26Q37 18 50 13Q63 18 68 26L50 30Z','#ff6652',2.4)
    + glass + line('M16 58v4m68-4v4',white,2.8);
  const submarine = shape('M11 41H89V64H11Z','#ff862d')
    + shape('M11 52Q11 24 37 24H63Q89 24 89 52Q89 82 63 82H37Q11 82 11 52Z','#ffca33')
    + solid('M13 53Q17 71 50 71T87 53Q88 80 61 80H39Q12 80 13 53','#f18d27')
    + shape('M18 53Q18 33 37 33H63Q82 33 82 53T63 74H37Q18 74 18 53Z','#263763',2.8)
    + line('M28 40h17','#5d78b4',3) + line('M15 51v5m70-5v5',ink,2.6)
    + line('M43 77h14',milk,2);
  const periscope = shape('M42 25V16Q42 11 47 11H62V20H53V25Z','#ffca33',2.5)
    + shape('M58 9H65V22H58Z','#ff6943',2.5);
  const propBot = pair(shape('M26 48Q8 32 9 47V60Q10 71 26 66Z','#295691')
      + line('M14 49v8','#73f1ff',3))
    + shape('M15 49Q15 24 50 24T85 49L76 73Q72 83 50 83T24 73Z','#6cdbc9')
    + solid('M18 52Q50 76 82 52L73 74Q70 81 50 81T27 74Z','#2e9ba0')
    + glass + solid('M39 74H61L55 79H45Z','#ffe159')
    + line('M31 32l6-2',milk,2.6);
  const propeller = line('M50 25V15',ink,4)
    + shape('M50 16Q27 5 24 16Q24 23 50 18Q73 29 76 18Q76 11 50 16Z','#ff5d4b',2.7)
    + oval(50,17,5,5,sun,2.6);
  const heads = [chick,cat,dog,bunny,panda,frog,robot,fox,penguin,seal,tiger,lion,koala,owl,
    shark,axolotl,dragon,unicorn,triceratops,octopus,mechaCat,rocket,submarine,propBot];

  // Keep all expression marks on the face, even on the frog's raised eyes.
  function eye(face, mood, left) {
    const panda = face === 4, frog = face === 5, robot = face === 6 || face >= 20;
    const frame = face === 0 || frog;
    const color = robot ? '#65faff' : panda ? white : ink;
    if (mood === 6) {
      const side = left ? -1 : 1;
      return oval(0,0,8,9,ink,panda || robot ? 0 : 1.2)
        + line('M-7 4Q0 12 7 4','#6ceaff',3)
        + oval(-2,-3,3.4,3.4,white) + oval(3,0,1.7,1.7,white)
        + oval(8*side,9,2.6,3.5,'#48d8ff',1.3);
    }
    if (mood === 7) return shape('M0-10L3-4L10-3L5 2L6 9L0 6L-6 9L-5 2L-10-3L-3-4Z','#ffcc26',2.3)
      + solid('M0-7L1-2L-5-1L-2-3Z',white);
    if (mood === 8) return shape('M0 9C-18-1-7-15 0-6C7-15 18-1 0 9Z','#ff3f71',2.3)
      + line('M-6-3l1-1','#ffced5',2.8);
    if (mood === 9) return oval(0,2,5.7,5.7,color) + oval(-1,1,1.7,1.7,robot || panda ? ink : white)
      + line(left?'M-8-2 8-1':'M-8-1 8-5',color,3.5);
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
    if (face === 6 || face >= 20) {
      const screen = ['M44 62Q50 68 56 62','M42 61Q50 70 58 61Z','M46 64Q54 65 57 60',
        'M47 63a3 3 0 1 0 6 0a3 3 0 1 0-6 0','M44 64h12','M47 63h6',
        'M44 65Q50 59 56 65','M42 61Q50 71 58 61','M42 62Q46 68 50 62Q54 68 58 62','M45 64Q53 66 58 60'];
      return line(screen[mood],'#83fffa',2.8);
    }
    const bird = face === 0 || face === 8;
    const frog = face === 5;
    const open = mood === 1 || mood === 2 || mood === 7 || mood === 8;
    if (face === 13) {
      const lower = mood === 3 ? oval(50,67,5,6,'#75213a',2.3) :
        open ? shape('M42 59Q50 87 58 59Z','#75213a',2.4)
          + solid('M47 68Q50 65 53 68Q50 73 47 68','#ff8280') : '';
      return lower + shape('M42 58Q50 50 58 58L50 66Z',sun,2.5) + line('M47 58l3-1',white,2.1);
    }
    if (bird) {
      const lower = mood === 3 ? oval(50,67,6.5,9,'#75213a',2.6)
        : open || mood === 0
          ? shape(open?'M38 62Q49 91 62 62Z':'M40 62Q49 84 60 62Z','#711e34',2.5)
            + solid(open?'M44 71Q50 66 56 71Q50 78 44 71':'M46 69Q50 66 54 69Q50 74 46 69','#ff8280')
          : '';
      return lower + shape('M37 62Q49 52 63 62Q53 69 37 62Z','#ff8729',2.5)
        + line('M46 60l5-1','#ffda75',2);
    }
    if (face === 19 && (mood === 0 || mood === 3)) return oval(50,66,6,mood === 3 ? 7 : 4,'#891e46',2.4);
    if (mood === 3) return oval(50,69,4.7,6,'#6f2641',2.6);
    if (face === 14 && [0,1,2,7,8].includes(mood)) return shape('M34 62Q50 66 66 62Q50 87 34 62Z','#802f48',2.6)
      + solid('M38 64L42 69L46 65L50 70L54 65L58 69L62 64Q50 67 38 64',white);
    if (mood === 1 || mood === 7) return shape('M40 65Q50 67 60 65Q59 76 50 76T40 65Z','#76273c',2.3)
      + solid('M44 73Q50 68 56 73Q50 77 44 73','#ff8480');
    if (mood === 4) return line('M43 69Q50 65 57 69',ink,2.8);
    if (mood === 5) return line('M46 67q4 3 8 0',ink,2.6);
    if (mood === 6) return line('M43 69Q46 65 50 68Q54 65 57 69',ink,2.6);
    if (mood === 8) return line('M41 65Q50 76 59 65',ink,2.8);
    if (mood === 9) return line('M43 68Q53 71 60 64',ink,2.9);
    if (mood === 2) return line('M42 66Q50 75 59 63',ink,3);
    return line(frog?'M36 63Q50 75 64 63':'M42 65Q45 71 50 65Q55 71 58 65M50 65V62',ink,2.7);
  }
  function features(face, mood) {
    const x = face === 5 ? 32 : face === 4 || face === 13 ? 34 : face === 2 ? 37 : 36;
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

  const valid = code => typeof code === 'string' && (
    (code.length === 4 && /^[0-9][0-5][0-7][0-7]$/.test(code)) ||
    (code.length === 6 && /^[0-9a-n][0-9][0-9a-f][0-9ab][0-7][0-5]$/.test(code))
  );
  const aerials = {6: antenna, 22: periscope, 23: propeller};
  function svg(code) {
    if (!valid(code)) return '';
    const [face, mood, extra, color, coat=0, pattern=0] = [...code].map(c => parseInt(c,36));
    const layers = extra >= 8 ? details.extra(face, extra) : null;
    const capped = [1,3,5,8,9,10,12,13].includes(extra);
    const back = layers ? layers.back : extra === 6 ? band : '';
    const aerial = capped || extra === 6 || (face === 23 && extra === 15) ? '' : aerials[face] || '';
    const head = capped && face === 0 ? chickUnderHat :
      face === 3 && [3,5,8,9,12,13].includes(extra) ? bunnyUnderHat : heads[face];
    const crest = face === 17 && !capped ? horn : '';
    const fit = face === 21 && extra === 1 ? 'translate(0 -3)' :
      face === 5 && extra === 4 ? 'translate(14 -3) scale(.78)' :
      face === 5 && extra === 5 ? 'translate(5 -4) scale(.9)' :
      face === 5 && extra === 1 ? 'translate(0 -3)' :
      face === 5 && (extra === 2 || extra === 3) ? 'translate(0 -6)' :
      extra === 4 ? 'translate(4 -4) scale(.94)' :
      face === 0 && extra === 5 ? 'translate(0 -3)' : '';
    const front = layers ? layers.front : fit ? `<g transform="${fit}">${hats[extra]}</g>` : hats[extra];
    return '<svg class="quiz-avatar" viewBox="0 0 100 100" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" focusable="false">'
      + `<circle cx="50" cy="50" r="49.5" fill="${colors[color].hex}"/>`
      + '<path d="M3 35A49.5 49.5 0 0 1 89 20Q41-4 3 35" fill="#fff" opacity=".25"/>'
      + '<path d="M4 68Q50 105 96 68A49.5 49.5 0 0 1 4 68" fill="#172452" opacity=".16"/>'
      + details.pattern(color, pattern)
      + `<g stroke="${ink}" stroke-linecap="round" stroke-linejoin="round">`
      + back + details.colorize(aerial + head + crest + features(face,mood),face,coat) + front + '</g></svg>';
  }

  const art = Object.freeze({ faces, expressions, extras, colors, coats:details.coats, patterns:details.patterns, valid, svg });
  if (typeof window !== 'undefined') window.QuizAvatarArt = art;
  if (typeof module !== 'undefined' && module.exports) module.exports = art;
})();
