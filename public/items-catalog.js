/**
 * お助けアイテム定義（サーバー・主催者・参加者で共有）
 * once: true = 1試合に1回まで
 */
const ITEM_CATALOG = [
  {
    id: 'delay5',
    name: '時の沙時計',
    emoji: '⏳',
    desc: '次の問題で、ほかの参加者の問題文が5秒遅れて流れ始めます。',
    once: false,
    maxUses: 2
  },
  {
    id: 'steal_stealth',
    name: 'こっそり1点奪取',
    emoji: '🥷',
    desc: '次の問題の開始時、単独1位の人から1点を受け取ります。自分が2位以下で、相手に1点以上あるときに使えます。部屋全体には知らせません。',
    once: true,
    exclusiveGroup: 'steal'
  },
  {
    id: 'steal_loud',
    name: '堂々1点奪取',
    emoji: '👑',
    desc: '次の問題の開始時、単独1位の人から1点を受け取ります。自分が2位以下で、相手に1点以上あるときに使えます。結果は部屋に通知します。',
    once: true,
    exclusiveGroup: 'steal'
  },
  {
    id: 'flip',
    name: 'さかさまビジョン',
    emoji: '🙃',
    desc: '次の問題で、ほかの参加者の問題文を上下逆さまに表示します。',
    once: false,
    maxUses: 2
  },
  {
    id: 'flash',
    name: '一瞬だけ全文',
    emoji: '⚡',
    desc: '次の問題で、ほかの参加者に問題文の全文を約1秒間見せてから、冒頭から順に表示します。',
    once: false,
    maxUses: 2
  },
  {
    id: 'bonusQ',
    name: '問題番号ボーナス',
    emoji: '🎯',
    desc: '次の問題で正解すると、通常の配点に問題番号と同じ点数を加えます。',
    once: true
  },
  {
    id: 'slow2x',
    name: 'のろまの呪い',
    emoji: '🐢',
    desc: '次の問題で、ほかの参加者の問題文を通常の半分の速さで表示します。',
    once: false,
    maxUses: 2
  },
  {
    id: 'lucky3',
    name: 'ラッキー+3',
    emoji: '🍀',
    desc: '次の問題で正解すると、通常の配点に3点を加えます。',
    once: true
  },
  {
    id: 'shield',
    name: 'シールド',
    emoji: '🛡️',
    desc: '使うとすぐに1枚装備します。ほかの人から受ける表示や回答時間への妨害を1枚につき1回防ぎます。使われるまで次の問題にも持ち越します。',
    instant: true,
    once: false,
    maxUses: 3
  },
  {
    id: 'timestop',
    name: 'タイムストップ',
    emoji: '⏱️',
    desc: '次の問題で、ほかの参加者の回答時間を3秒短くします。通常の10秒なら7秒になります。',
    once: false,
    maxUses: 2
  },
  {
    id: 'mirror',
    name: 'ミラー文字',
    emoji: '↔️',
    desc: '次の問題で、ほかの参加者の問題文を鏡文字のように左右反転して表示します。',
    once: false,
    maxUses: 2
  },
  {
    id: 'jackpot',
    name: 'ジャックポット',
    emoji: '💎',
    desc: '次の問題で正解すると、その問題で獲得する点数が2倍になります。',
    once: true
  },
  {
    id: 'swap_leader',
    name: '逆転のカード',
    emoji: '🔄',
    desc: '次の問題の開始時、自分と単独1位の人の得点を交換します。自分が2位以下で、1位との差が5点以内のときに使えます。',
    once: true,
    exclusiveGroup: 'score_swap'
  },
  {
    id: 'underdog2x',
    name: '下克上ダブル',
    emoji: '📈',
    desc: '予約した時点で4位以下なら、その後に順位が変わっても、次の問題で正解すると獲得点が2倍になります。',
    once: true
  },
  {
    id: 'tax_leader',
    name: 'トップ課税',
    emoji: '💸',
    desc: '次の問題の開始時、単独1位の人から、上位のほかの参加者に1点ずつ移します。最大2人までで、1位の持ち点と受け取る人数を超えて差し引くことはありません。',
    once: true
  },
  {
    id: 'snipe',
    name: 'スナイプ2点',
    emoji: '🎯',
    desc: '次の問題の開始時、自分より一つ上の得点にいる1人から2点を受け取ります。相手が1人で、その人に2点以上あるときに使えます。',
    once: true,
    exclusiveGroup: 'steal'
  }
];

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ITEM_CATALOG;
}
if (typeof window !== 'undefined') {
  window.ITEM_CATALOG = ITEM_CATALOG;
}
