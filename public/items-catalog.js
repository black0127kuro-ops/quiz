/**
 * お助けアイテム定義（サーバー・主催者・参加者で共有）
 * once: true = 1試合に1回まで
 */
const ITEM_CATALOG = [
  {
    id: 'delay5',
    name: '時の砂時計',
    emoji: '⏳',
    desc: 'ほかの人には問題文が5秒遅れて表示されます。',
    once: false,
    maxUses: 2
  },
  {
    id: 'steal_stealth',
    individualOnly: true,
    name: 'こっそり1点奪取',
    emoji: '🥷',
    desc: '単独1位からひそかに1点獲得。自分が2位以下で、相手が1点以上なら使えます。',
    once: true,
    exclusiveGroup: 'steal'
  },
  {
    id: 'steal_loud',
    individualOnly: true,
    name: '堂々1点奪取',
    emoji: '👑',
    desc: '単独1位から1点獲得し、全員に知らせます。自分が2位以下で、相手が1点以上なら使えます。',
    once: true,
    exclusiveGroup: 'steal'
  },
  {
    id: 'flip',
    name: 'さかさまビジョン',
    emoji: '🙃',
    desc: 'ほかの人の問題文が上下逆さまになります。',
    once: false,
    maxUses: 2
  },
  {
    id: 'flash',
    name: '一瞬だけ全文',
    emoji: '⚡',
    desc: 'ほかの人に問題文を約1秒だけ全文表示。すぐに消えて冒頭から流れます。',
    once: false,
    maxUses: 2
  },
  {
    id: 'bonusQ',
    teamBonus: true,
    name: '問題番号ボーナス',
    emoji: '🎯',
    desc: '正解すれば問題番号の分だけ加点。第5問なら通常の配点に5点が加わります。',
    once: true
  },
  {
    id: 'slow2x',
    name: 'のろまの呪い',
    emoji: '🐢',
    desc: 'ほかの人には問題文が半分の速さで流れます。',
    once: false,
    maxUses: 2
  },
  {
    id: 'lucky3',
    teamBonus: true,
    name: 'ラッキー+3',
    emoji: '🍀',
    desc: '正解でさらに3点獲得。',
    once: true
  },
  {
    id: 'shield',
    name: 'シールド',
    emoji: '🛡️',
    desc: 'すぐに装備し、問題文や持ち時間への妨害を1枚で1回防ぎます。防ぐまで次の問題にも持ち越せます。',
    instant: true,
    once: false,
    maxUses: 3
  },
  {
    id: 'timestop',
    name: 'タイムストップ',
    emoji: '⏱️',
    desc: 'ほかの人の回答時間を3秒短縮。通常の10秒なら7秒になります。',
    once: false,
    maxUses: 2
  },
  {
    id: 'mirror',
    name: 'ミラー文字',
    emoji: '↔️',
    desc: 'ほかの人の問題文が左右反転します。',
    once: false,
    maxUses: 2
  },
  {
    id: 'jackpot',
    teamBonus: true,
    name: 'ジャックポット',
    emoji: '💎',
    desc: '正解で通常の配点が2倍に。一斉回答の先着ボーナスは対象外です。',
    once: true
  },
  {
    id: 'swap_leader',
    individualOnly: true,
    name: '逆転のカード',
    emoji: '🔄',
    desc: '単独1位と持ち点を交換。自分が2位以下で、1位と5点差以内なら使えます。',
    once: true,
    exclusiveGroup: 'score_swap'
  },
  {
    id: 'underdog2x',
    individualOnly: true,
    name: '下克上ダブル',
    emoji: '📈',
    desc: '予約時に4位以下なら正解で獲得点が2倍に。予約後に順位が上がっても有効です。',
    once: true
  },
  {
    id: 'tax_leader',
    individualOnly: true,
    name: 'トップ課税',
    emoji: '💸',
    desc: '単独1位の持ち点から、続く上位2人までに1点ずつ分配します。1位が1点なら配るのは1点だけです。',
    once: true
  },
  {
    id: 'snipe',
    individualOnly: true,
    name: 'スナイプ2点',
    emoji: '🎯',
    desc: '自分のすぐ上の得点の人から2点獲得。相手が1人で、2点以上持っているときに使えます。',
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
