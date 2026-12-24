# GitHub Pages版の運用

GitHub Pages版は、DBを使わない静的ニュースポータルです。GitHub ActionsがRSS / Atomを6時間ごとに取得し、`pages/data/news.json` と `pages/data/feeds.json` を更新してコミットします。mainで収集に成功すると、後続ジョブが公開処理を直接呼び出し、 `pages/` をGitHub Pagesへ公開します。

## 公開URL

公開サイトは [https://ma-san229.github.io/personal-ai-news-hub/](https://ma-san229.github.io/personal-ai-news-hub/) です。2026年8月21日に、Engineer's Digest（ponkotsu.dev）のAtomフィードから31件の記事が表示されることを確認しました。

## 情報源を追加・変更する

`pages/data/feeds.json` の `feeds` 配列に、`id`、`name`、`url`、`category`、`enabled` を登録します。カテゴリ値は `ai_seitaishi` または `engineer` のいずれかです。URL確認前の情報源は、`enabled` を `false` に設定してください。

| 項目 | 内容 |
| --- | --- |
| `url` | RSSまたはAtomの公開URL |
| `category` | `ai_seitaishi` または `engineer` |
| `enabled` | `true` のフィードだけを定期取得 |
| `lastStatus` | 直近のActions実行で更新される取得状態 |

## 手動実行

GitHubの **Actions** タブから **Collect RSS News** を選び、**Run workflow** を実行すると即時に記事を更新できます。mainでの収集成功後に、GitHub Pagesも自動公開されます。

> GitHub Actionsのスケジュール実行はGitHub側で遅延する場合があります。更新を急ぐ場合は手動実行を使用してください。

## 日報の検証
日本時間の前日末まで36時間を対象に、人気30、鮮度25、関連性30、公式性15の配点で選ぶ。はてブ件数がなければ残り70点を100点換算する。タイトルの表記揺れを除いてまとめ、同じホストからは2件まで。まとめサイトのEngineer's Digestは一覧に残す。媒体ごとに最新7件を優先して計500件を保持する。
node --test tests/*.test.mjs で確認。障害時は前回成功版を維持し、必要に応じて変更PRをrevertする。

## Gemini 日報
課金を有効にしていない専用プロジェクトのキーを Actions の GEMINI_API_KEY に登録する。キーは公開ファイルに置かない。公開記事の題名と抜粋（最大1200字）だけを Gemini 3.8 Flash（gemini-3.8-flash） にまとめて送る。未設定・失敗時は出典を残す。自動的な有料モデル切替は行わない。プロンプトは scripts/prompts/daily.md。重要度は既存スコアの80点以上がS、65点以上がA、45点以上がB、残りがC。人手による事実検証ではない。

トップは最新の日次JSONから目次、記事要約、重要度、出典、日付選択を直接表示します。未生成時は配信元抜粋（利用可能な場合）と失敗状態を明示し、AI要約として扱いません。従来のニュース一覧は下部に残ります。
