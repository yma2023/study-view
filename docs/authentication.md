# 本人用の無料認証：Cloudflare Access

## 実装と有効化の区別

アプリ入口 `build/sites-worker.ts` で全リクエストを検証する。Cloudflare AccessのRS256署名、発行元、アプリAUD、期限、本人メールアドレスが一致する場合のみ通す。認証設定がない公開環境は503、不正な認証は401/403になる。`oai-authenticated-user-*` などの任意のヘッダーだけでは許可しない。更新要求は別サイトのOriginも拒否する。

静的ファイルも `assets.run_worker_first: true` で同じ検証を通してからASSETSへ渡す。将来の本番設定でもこの指定とASSETSバインディングを保持する。認証設定だけで「公開済み・保護済み」とは判断しない。

現在はローカル実装とテストまで。CloudflareアカウントでのAccess作成・公開先との紐付け・実ログイン試験は未実施。既存SitesのIDと公開権限は変更していない。SitesのChatGPTログインとCloudflare Accessは別の認証経路なので、Cloudflare直運用を選んだ場合の設定を以下に記す。

## Cloudflare側で用意するもの

1. 自分のCloudflareアカウントでZero TrustのFreeプランを選ぶ。有料プランを選ばない。公式料金は50ユーザーまで無料（2026-11確認）。アプリ実行やPDF保存の費用とは別。
2. チーム名を作成し `https://チーム名.cloudflareaccess.com` を控える。
3. 本番Workerの公開先を確定する。独自ドメインなしでもworkers.devをAccessで保護できる。ローカルの仮D1 ID・R2名を本番に転用してデプロイしない。
4. Accessアプリに公開ホスト全体を登録する。`/api` やPDF・画像を除外しない。別ホストのプレビューURL等も保護するか無効化する。
5. AllowポリシーのIncludeは **本人のメールアドレス1件** に限定する。Everyone・メールドメイン全体・Bypassを使わない。One-time PINでのメール認証ならOAuth開発者登録は不要。アカウントの設定操作は本人が行う。
6. AccessアプリのApplication Audience（AUD）を控える。

## Worker環境変数

本番用の設定・環境変数に以下を設定する。これは鍵やトークンではない。本人のアドレスはチャットや管理画面で確認して設定し、公開するソースへの直書きは避ける。

```text
ACCESS_TEAM_DOMAIN=https://your-team.cloudflareaccess.com
ACCESS_AUD=Accessアプリに表示されたAUD
ACCESS_ALLOWED_EMAILS=本人のメールアドレス
```

`STUDY_LOCAL_MODE` は本番に設定しない。仮に残っていても公開ホストでは無効。ローカルは `npm run dev` で従来どおり利用でき、ビルド確認の `npm start` はローカル設定とlocalhost/127.0.0.1からのみ認証なしで利用できる。ローカルLANの開発サーバーはこの認証では保護されない。

## 有効化後の確認

- iPadの未ログインSafariで公開URLを開き、Accessのログイン画面になること。
- 許可した本人だけがログインでき、別アドレスは拒否されること。
- 未ログインでAPI・PDF・画像のURLを直接開いても内容が返らないこと。
- JWTのない直接のWorker URL・別公開経路が認証を迂回できないこと。
- ログイン後にPDF・ノート・同期が使えること。同期時のログイン切れは未送信データを保持して再ログイン後に再試行すること。

端末に既にダウンロード・キャッシュしたPDFやノートは、サーバー認証で遠隔削除されない。共有端末には端末保存を有効化しない。Service Workerのオフライン保存は認証の代わりではない。

公式資料：
- https://www.cloudflare.com/plans/zero-trust-services/
- https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/
- https://developers.cloudflare.com/workers/configuration/cloudflare-access/
