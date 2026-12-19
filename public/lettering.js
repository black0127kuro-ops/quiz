// Hand-drawn 100-unit outlines shared by the header SVGs and the opening.
// Rebuild the two static lockups with node tools/brand.js after changing these.
(() => {
  const dashes = 'M12 24L18 2L55 10L48 33ZM3 54L9 32L46 40L39 63Z';
  const lettering = {
    dashes,
    name: 'クイズハヤオシア',
    quiz: [
      // ク
      'M32 2H58L54 14H97C94 60 69 88 22 99L12 77C45 71 62 58 68 35H44Q34 51 15 62L1 44Q23 30 32 2Z',
      // イ
      'M4 46C31 39 58 23 75 1L98 13Q84 32 67 43V98H40V59Q27 65 12 68Z',
      // ズ
      'M5 12H62L69 27H89Q83 46 71 60L99 81L81 99L54 76Q36 91 12 99L0 78Q40 66 57 34H5ZM62 0H76L86 21H72ZM82 0H96L106 21H92Z'
    ],
    hayaoshia: [
      // ハ
      'M19 8H46C45 48 39 72 21 98L-3 84C12 62 18 38 19 8ZM55 8H82L103 91L74 97Z',
      // ヤ
      'M15 7L41 2L46 21L97 13C96 39 88 56 72 71L52 58Q62 49 65 40L51 43L63 94L36 99L24 47L2 51L-3 28L19 25Z',
      // オ
      'M3 18H55V3H82V18H98V41H82V80Q82 98 63 98H42L37 75H52Q55 75 55 71V57Q41 76 13 90L-2 69Q24 58 39 41H3Z',
      // シ
      'M9 72C46 70 64 55 75 20L99 32C86 75 59 95 16 98Z' + dashes,
      // ア
      'M3 6H99Q98 53 57 67L52 57Q46 84 19 100L0 81Q27 67 27 36H54L53 44Q64 40 69 29H3Z'
    ]
  };
  if (typeof module !== 'undefined') module.exports = lettering;
  else window.QuizLettering = lettering;
})();
