/**
 * 効果音 ラベル定義（B 方式: 主催者ブラウザのみ・参加者は無音）
 *  サーバ共有プリセットは廃止（再配布リスクを避けるため）。
 */
window.SOUND_LABELS = {
  opening:          'オープニング',
  deden:            '出題',
  buzz:             '早押し',
  correct:          '正解',
  wrong:            '不正解',
  item:             'アイテム発動',
  countdown:        '回答・自動進行の残り3秒',
  countdownEnd:     '次の問題へ自動で進む合図',
  resultsBuildup:   '結果発表のドラムロール',
  resultsReveal:    '優勝発表',
  resultsApplause:  '参加者の拍手（リアクション）'
};

window.SOUND_KEYS_ORDERED = Object.keys(window.SOUND_LABELS);
