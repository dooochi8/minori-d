# minori-d の開発支援スキル

minori_v2 と同じスキルを入れています。pstack 69本（2本は既存と同名）と dev-base・Emil・ECC 由来を合わせて `.agents/skills` に100本、Matt Pocock skills が `.cursor/skills` から21本です。

## 使い分け

| スキル | 用途 |
|---|---|
| `orient` | 初めて読むリポジトリの構成・主要経路を把握 |
| `search-first` | 依存・連携・共通機能の導入前と、補助関数・試験の土台を書く前に、既存実装と候補を比較 |
| `poteto-mode` | [AGENTS.md](../AGENTS.md) の「進め方」が挙げる場面で、playbookを選んで進める |
| `dev-base` | 既存の呼び出しを依頼の共通手順へ接続 |
| `grill-me` | 要件・設計の前提を一問ずつ詰める |
| `grilling` | 独立した質問をラウンドで確認する |
| `write-a-prd` | 問題・範囲・受け入れ条件をPRDへ整理 |
| `prd-to-issues` | PRDを成果単位のIssue案へ分解 |
| `github-workflow` | PR・CI・レビュー・マージを GitHub で扱う |
| `mistake-to-rule` | 同じレビュー指摘・繰り返すミスを、型・lint・`harness.config.json` のルールと試験へ変え、悪例で失敗することを示す |
| `plan-handoff` | 別担当へ作業を渡す場合の実行指示書 |
| `plan-eng-review` | 実装前の技術設計・データ・エラー処理のレビュー |
| `plan-design-review` | 画面導線・空・エラー・読み込み中の状態をレビュー |
| `emil-design-eng` | UI・操作感・アニメーション・アクセシビリティを改善 |
| `tdd` | 失敗テストから最小の修正へ進める |
| `debug` | 再現・仮説・切り分けで原因を特定 |
| `verify` | テスト・型・lint・手動確認の証拠を残す。実アプリは `pnpm drive` で動かす |
| `review-diff` | 差分の不具合・単純化余地をレビュー |
| `thermos` | thermo-nuclearの2種類のレビュー（バグ・セキュリティと保守性）を並行に行い統合。すべての PR で使う。手順は `docs/github.md` の「レビュー」 |
| `no-prose` | 構造化されていないエージェント向けの文章（AGENTS.md・スキル等）を監査し、機械で守れる規則を検査へ移して残りを盲検の除去評価で削る上流版。AGENTS.md を見直す時に使う |
| `correct` | 繰り返すミスを構造・型・lint・試験で再発不能にする上流版。このリポジトリのルール追加は `mistake-to-rule` と `harness.config.json` に従う |
| `poteto-help` | pstackのスキル・playbook・原則の選び方を質問する |
| `security-review` | 認証・認可・外部入力・秘密情報・決済の変更を確認 |
| `improve-codebase-architecture` | 設計上の摩擦と改善案を整理 |
| `show-me` | 構造・処理順・比較を必要に応じて図解 |
| `smart-docs` | コードを根拠に構成・主要フローを文書化 |
| `empirical-prompt-tuning` | 独立実行の証拠を使って指示文を評価・改善 |

画面の動きには `animate`、`apple-design`、`mobile-native`、`review-animations` などの Emil のスキルを使います。pstack の全スキルの用途は [manifest](pstack-manifest.json) にあります。組み合わせ方は [ワークフロー](workflows.md)。

一覧に出ないときは、新しいセッションを始めるか、`.agents/skills/<名前>/SKILL.md` を直接読みます。

## 配置と検査

- 正本は `.agents/skills/<name>/`。`.claude/skills/<name>` は相対リンク。
- `.agents/skills` にない名前は `.cursor/skills/<name>`（Matt Pocock skills）へリンクする。同名なら `.agents/skills` を優先する。
- リンクは `bash scripts/sync-skills.sh` で作り、`pnpm check:skills` で検査する。既存の項目は上書きしない。

## 出典

| スキル | 出典 |
|---|---|
| pstack | [採用記録](pstack-adoption.md) |
| `search-first`・`security-review`・`verify` | [affaan-m/ECC](https://github.com/affaan-m/ECC)（[MIT](third-party/ecc/LICENSE)）を日本語化・整理したもの |
| Emil のスキル | [emilkowalski/skills](https://github.com/emilkowalski/skills)。各フォルダの `UPSTREAM.md` と `LICENSE` |
| Matt Pocock skills | [mattpocock/skills](https://github.com/mattpocock/skills)。`.cursor/skills/skills-lock.json` と `LICENSE` |
| `grilling` | [mattpocock/skills](https://github.com/mattpocock/skills) を日本語化したもの。フォルダの `references/upstream.md` と `LICENSE` |
| `smart-docs` | sopaco/deepwiki-rs。フォルダの `UPSTREAM.md` と `LICENSE` |
| `show-me` | [humanlayer/skills](https://github.com/humanlayer/skills)。フォルダの `UPSTREAM.md` と `LICENSE` |
| そのほか | `dooochi8/dev-base` |

すべて minori_v2 から写しました。minori_v2 専用の `fuzz-release`・`handoff-brief` と、iOS・Expo 用の `write-swift`・`animate-expo` は入れていません。`github-workflow` と `verify` は minori-d 用に書き直しました。minori_v2 の PR を根拠にした「繰り返したミス」の節は外し、[指摘の台帳](harness/mistakes.md) はminori-d の指摘だけで始めます。
