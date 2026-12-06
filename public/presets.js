/**
 * 効果音 ラベル定義（B 方式: 主催者ブラウザのみ・参加者は無音）
 *  サーバ共有プリセットは廃止（再配布リスクを避けるため）。
 */
window.SOUND_LABELS = {
  deden:            'デデン (出題開始)',
  correct:          'ピンポンピンポーン (正解)',
  wrong:            'ブー (不正解)',
  buzz:             'ブザー (早押しボタン)',
  countdown:        '次の問題まで残り10秒',
  countdownEnd:     '次の問題へ自動で進む合図',
  resultsBuildup:   '結果発表のドラムロール',
  resultsReveal:    '結果発表 ジャジャーン (発表時のファンファーレ)',
  resultsApplause:  '参加者の拍手（リアクション）'
};

window.SOUND_KEYS_ORDERED = [
  'deden', 'correct', 'wrong', 'buzz',
  'countdown', 'countdownEnd',
  'resultsBuildup', 'resultsReveal', 'resultsApplause'
];
