# Study View

PDF・日付別メモ・復習用のX印・しおり・ポモドーロを、カレンダーから一緒に使う個人用Webアプリです。

目標は **どのPCでも同じURLから学習の続きを開けること** と、iPadで快適に閲覧・復習できることです。現在はローカルで動きます。クラウドへの公開・実データ移行・アクセス制限はこれから整えます。

## 普段使うコマンド

Node.js 22.13以降、Python 3.11以降を使用します。コマンドはプロジェクトのルートで実行します。

```sh
npm run install:ci
npm run dev
```

`http://localhost:8003` を開きます。初回も必要なDB更新を自動で適用します。起動のたびに全体をビルドする必要はありません。ソースを変更すると開発画面に反映されます。

| やりたいこと | コマンド |
| --- | --- |
| 開発・普段のローカル利用 | `npm run dev` |
| 変更後の一括確認（型・テスト・ビルド） | `npm run check` |
| ローカルデータのバックアップ（アプリ停止後） | `npm run data:backup` |
| ビルド結果をローカルで確認 | `npm start`（先に `npm run build`） |

## ファイルの案内

| 場所 | 内容 |
| --- | --- |
| `features/` | カレンダー、学習画面、PDFビューア |
| `components/` | メモエディタ、タイマー、共通UI |
| `app/` | ページの入口・API・共通スタイル |
| `lib/` | メモ・PDF・Markdownなどの処理 |
| `db/` / `drizzle/` | DB定義 / DB更新履歴 |
| `tests/` | 動作確認用のテスト |
| `wrangler.local.jsonc` | ローカル用のDB・ファイル保存設定 |
| `build/` / `scripts/` | 起動・ビルド・バックアップなどの基盤 |
| `.openai/hosting.json` | 既存Sitesの公開先・保存先の宣言 |

`.wrangler/state/` は実際のメモ・PDF・画像、`.legacy/` は旧アプリの復旧用データです。どちらも削除しないでください。`dist/`、`node_modules/`、`public/pdfjs/` は再生成できます。

詳しい作業手順は [開発・データ管理](docs/development.md)、今後の進め方は [クラウド・iPad対応の方針](docs/cloud-roadmap.md) を参照してください。開発を引き継ぐ際の約束は [AGENTS.md](AGENTS.md) にまとめています。
