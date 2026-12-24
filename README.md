# Personal AI News Hub

AI・開発の公開技術ニュースを収集・整理し、日次の日本語ダイジェストとして読むための個人用ニュースポータルです。

## 公開サイト

[最新の技術ニュースを読む](https://ma-san229.github.io/personal-ai-news-hub/)

## 現在の機能

- RSS / Atomの定期収集、カテゴリ・記事のランキング、重複排除
- 最新の日次レポートをトップページに表示（目次、出典リンク、重要度S/A/B/C、日付別アーカイブ）
- Gemini 3.8 Flashによる日本語要約の生成処理。APIキー未設定・生成失敗・根拠不足の場合は状態と利用可能な配信元抜粋を明示
- GitHub Actionsによる6時間ごとの更新とGitHub Pagesへの公開

詳しくは [GitHub Pages運用ガイド](GITHUB_PAGES.md)、[初期フィード調査メモ](research-notes.md)、[アプリ版運用手順](OPERATIONS.md) を参照してください。

## 参考プロジェクトと導入候補

| プロジェクト | 参考にする設計 |
| --- | --- |
| [Engineer's Digest](https://www.ponkotsu.dev/) | 日次ダイジェストを直接読める画面 |
| [Ma-san229/mametech-news](https://github.com/Ma-san229/mametech-news) | 事実と示唆を分けた日報 |
| [beniyasan/research_info（AI Researcher）](https://github.com/beniyasan/research_info) | 情報源の選定・検証・評価を継続的に改善する収集基盤 |

### research_infoから学ぶ今後の改善

- Web検索による採用記事の事実検証と根拠の明示
- 新規情報源の候補発見、採用実績・評価に応じた情報源の見直し
- 週次・月次レポート、必要に応じたGoogle Drive同期およびDiscord通知・評価

上記は設計上の参考・導入候補であり、research_infoのコードやSkillをインストールしたという意味ではありません。現行のGitHub Pages運用と既存のGemini設定は維持します。外部APIや連携の導入前に利用条件、費用、安全性を確認します。

## ライセンス

[MIT](LICENSE)
