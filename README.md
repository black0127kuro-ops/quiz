# クイズハヤオシア

司会・参加者・観覧者が同じ部屋で遊べる早押しクイズです。口頭、選択式、文字入力、○×、画像の箇所指摘に対応しています。
**4桁の部屋番号** で主催者と参加者が同じセッションに集まり、主催者が出題・正誤判定、参加者が早押しボタンで挑むスタイルです。

このリポジトリ単体で **ブラウザ内の問題セット保存 / スコア表 / 効果音差し替え** を備え、Node.js が動く環境にそのままインターネット公開できます。箇所指摘の画像は部屋のメモリ上で扱い、クイズ中は参加者と観覧者に配信します。

---

## 機能一覧

### 基本機能
- 部屋（4桁番号・ランダム発行）／ニックネーム参加
- 出題文を **1 文字ずつ全員に同期表示**（速度調整可）
- 早押し（**1/100 秒精度・上位5名表示**）
- 1 番手に **10 秒カウント** で回答権 → 0 で自動不正解 → 次順位へ
- 「続きを流す」「最初から」「次の問題」で順位リセット
- 主催者の操作音: **デデン / ピンポン / ブー / ブザー**

### 拡張機能（v1.1）
- **問題セットの保存・読込・削除**（主催者ブラウザの localStorage のみ。サーバーには送信しない）
- **エクスポート / インポート**（単一 JSON。旧版の画像フィールドは無視）
- **スコア表**：参加者ごとの正解数を全員の画面に常時表示。主催者は手動加減点・全リセットも可。
- **利用規約**（`/terms.html`）… 公開運用向けの禁止事項・データ取り扱い
- **効果音の差し替え**：4 種それぞれを
  - **無音 (デフォルト)**
  - **内蔵合成音**（ブラウザで波形を生成）
  - **マイ音源（このブラウザのみ）** — お手元の mp3/wav/ogg を読み込み、`IndexedDB` に保存
  
  から選べます。**マイ音源は主催者のブラウザだけに保存され、サーバや他参加者には一切送信されません**。
  
  なお参加者の画面では音は鳴らず、視覚的なフラッシュ（緑/赤）のみが表示されます。対面プレイなら主催者PCのスピーカーから全員に音が届きます。

---

## ローカル起動

Node.js 18 以降。

```powershell
cd "C:\Users\user\Documents\quiz HP"
npm install
npm start
```

ブラウザで `http://localhost:3000` を開き、「部屋をつくる」または「参加する」を選択。

同一 LAN の別端末から参加するときは、PC の IP（例 `192.168.x.x`）を控えてその端末のブラウザで `http://192.168.x.x:3000` を開きます（必要ならファイアウォールでポート 3000 を許可）。

---

## インターネット公開（おすすめ: Render）

無料・GUI のみで、WebSocket 対応の Node.js を公開できます。

### 手順（Render）
1. **GitHub** にこのプロジェクトを push します。
   ```powershell
   cd "C:\Users\user\Documents\quiz HP"
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/<あなたのID>/quiz-buzzer.git
   git push -u origin main
   ```
2. https://render.com にサインアップ → 「**New +**」→「**Web Service**」を選択。
3. GitHub 連携でこのリポジトリを選び、`render.yaml` が自動検出されるのでそのまま **Create Web Service** を押下。
   - 自動検出されない場合は手動で:
     - Environment: **Node**
     - Build Command: `npm install`
     - Start Command: `npm start`
4. 数分後に `https://quiz-buzzer-xxxx.onrender.com` のような URL が払い出されます。これがそのままサイト URL。
5. 主催者はその URL で「部屋をつくる」、参加者は同 URL を開いて 4 桁番号で参加。

> Render 無料プランの注意: 約 15 分アクセスが無いとスリープし、起動に十数秒かかります。問題セットはブラウザ保存のためサーバー再起動の影響は受けません。クイズ進行中の部屋データはメモリのみです。

### 代替 1: Fly.io（永続ボリューム対応・無料枠あり）

```powershell
# Fly CLI を入れて
iwr https://fly.io/install.ps1 -useb | iex
fly auth signup     # または fly auth login

cd "C:\Users\user\Documents\quiz HP"
fly launch --no-deploy --copy-config   # 同梱の fly.toml を利用
fly deploy
```

`https://<アプリ名>.fly.dev` で公開されます。

### 代替 2: Railway（GUI で簡単）

1. https://railway.com → New Project → Deploy from GitHub。
2. このリポジトリを選択（`railway.json` が自動検出されます）。
3. 立ち上がったサービスで「Settings」→「Networking」→「Generate Domain」。
4. その URL が公開 URL。

### 代替 3: Glitch / Replit などの簡易ホスティング

- そのまま `npm install && npm start` で動きます。
- WebSocket（Socket.IO）対応のホスティングを選んでください（Vercel など Serverless Functions のみは不可）。

---

## 使い方

### 主催者
1. トップの「司会の方　部屋をつくる」を開き、規約に同意して部屋を作成します。
2. 参加者にその番号と公開 URL を共有。
3. 司会席の「問題を追加」で、問題文・正解・解説・配点を入力します。会場のスクリーンには「会場に投影する」から開く専用画面を映します。
4. 問題を選んで「出題する」を押すと、参加者と投影画面に問題文が流れます。
5. 押された瞬間に出題ストップ＆10秒カウント開始 → 口頭回答を聞いて **正解 / 不正解** を判定。
6. 「**続きを流す**」「**次の問題へ**」で順位リセット & 進行。
7. 問題の準備からセットを保存・読み込みできます。別の端末に移す場合はファイルに書き出します。
8. 進行の設定から、文字の速さや効果音、アイテムの種類を変更できます。

### 参加者
1. トップページで部屋番号 + ニックネームを入力 → 「参加する」。
2. 大きな赤い **押** ボタンをクリック / タップ（**スペースキー** でも可）。
3. 上位 5 位までの名前・タイム・スコアが画面に表示されます。
4. 「あなたの番です」と表示されたら口頭で答えます。通信が途切れた場合は、元のタブで60秒以内に再接続すると同じ席と得点に戻れます。

---

## 持ち込み素材の取り扱い

画像は参加者・観覧者に配信され、書き出した問題セットにも含まれます。音源は司会の端末に保存されます。自作素材か、配信・会場再生・録画・再配布など予定する用途に使えると確認したものを選んでください。

---

利用規約は `public/terms.html`（公開 URL は `/terms.html`）を参照してください。

---

## ディレクトリ構成

```
quiz HP/
├── package.json
├── server.js                 # Express + Socket.IO サーバ
├── README.md
├── Dockerfile / .dockerignore
├── render.yaml               # Render Blueprint
├── fly.toml                  # Fly.io 設定（永続ボリューム付き）
├── railway.json              # Railway 設定
└── public/
    ├── index.html            # ホーム（部屋作成 / 参加）
    ├── terms.html            # 利用規約
    ├── guide.html            # 使い方
    ├── host.html / host.js   # 主催者画面
    ├── player.html / player.js # 参加者画面
    ├── quiz-sets-store.js    # 問題セット（localStorage）
    ├── style.css
    ├── sound.js              # 効果音再生（合成 + URL）
    └── presets.js            # 効果音プリセット定義（Mixkit 直リンク）
```

---

## ライセンス

本アプリのコードは MIT。内蔵合成音（`public/sound.js`）はブラウザで波形を合成します。「マイ音源」機能で読み込む音源はそれぞれの素材ライセンスに従います（本アプリはサーバへ送信せずブラウザ内に閉じる設計）。
