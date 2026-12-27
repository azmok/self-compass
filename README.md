# Self Compass

自分の **人間関係性・ビジネス分野・情報処理能力・自己内省系能力**（4領域・16軸）を、質問回答とブラウザ側で匿名化した行動データからパラメーター化する Web アプリ。

- ライブ URL: https://self-compass-ol45bcnnsa-as.a.run.app
- 既定 AI モデル: `gemini-helium`（思考レベル `MEDIUM`、長文の一次圧縮は `MINIMAL`）
- デザイン: `azmok/design-catalog` の既定（`Roboto Mono` + `Zen Kaku Gothic New`、ニューモーフィズム、スイスの6配色・初期値 `mono-bleu`、アイコン優先、日英切替、ライト／ダーク切替）

## 特徴

1. **4領域・16軸の診断**：クイック（16問）／詳細（32問）＋自由記述メモ
2. **ブラウザ側での匿名化＆生データ非保存**：LINE トーク履歴（`.txt`）・LinkedIn PDF・SNS 書き出し（JSON / CSV / TXT）・スクショ画像・貼り付けテキストをブラウザ内で伏せ字化し、解析後は生データを破棄してスコアと件数のみ保存
3. **SNS 外部連携枠**：連携なしの取り込みをメインにしつつ、X / LinkedIn / Instagram の OAuth プラグイン差し込み枠を分離
4. **2段階 AI 解析＋ローカル簡易試算**：API キー無しでも「ローカル簡易試算」ですぐ体験可能。Gemini（既定）・OpenAI・Anthropic に対応
5. **セキュリティ**：本人専用の認証・owner-scoped `firestore.rules`（監査 4/5）で保護。`.env` は Git 管理・デプロイから除外

## ローカル起動

```bash
npm install
cp .env.example .env   # 必要に応じて GEMINI_API_KEY 等を設定
npm run build
npm start
```

開発時は `npm run dev`（`http://localhost:5173`、`/api` は `8080` へプロキシ）。

## 環境変数（`.env.example`）

| 変数 | 既定値 | 説明 |
| --- | --- | --- |
| `GEMINI_API_KEY` | 空 | Gemini API キー（任意。ブラウザの設定パネルから入力＆保存も可能） |
| `GEMINI_MODEL` | `gemini-helium` | 既定 Gemini モデル ID |
| `GEMINI_THINKING_LEVEL` | `MEDIUM` | `MINIMAL` / `LOW` / `MEDIUM` / `HIGH` / `XHIGH` |
| `OPENAI_API_KEY` | 空 | OpenAI API キー（任意） |
| `ANTHROPIC_API_KEY` | 空 | Anthropic Claude API キー（任意） |
| `PORT` | `8080` | サーバー待受ポート |

<small>作成：おジェ（Gemini / Antigravity）・2026-12-27</small>
