# minori-d Repository Rules

minori space（スライド作成アプリ）のルール。開発の進め方は [minori_v2](https://github.com/dooochi8/minori_v2) に合わせ、この大きさのアプリに要るものだけを置く。ここには自動検査で捕まえられない判断だけを書く。

## Communication

- 日本語で結論から簡潔に報告する。
- 日付・期限は JST（Asia/Tokyo）で扱う。
- 未取得、未実行、結果未確認を成功として報告しない。

## Sources of truth

- 実装イシュー（目的・範囲・進捗・完了条件）は Linear。ワークスペース `dooochi`、チーム `hirano`、プロジェクト `minori space`。手順は `docs/linear.md`。新しい実装 GitHub Issue は作らない。
- PR、CI、レビュー、マージは GitHub `dooochi8/minori-d`。手順は `docs/github.md` と `.agents/skills/github-workflow/SKILL.md`。
- 設計判断、検証手順はこのリポジトリの `docs/` と `README.md`。
- 色・角丸・影・書体は minori_v2 の `apps/client/app/tokens.css`（「日だまり」）に合わせ、`app/globals.css` のトークンで持つ。minori_v2 は参照だけで、変更しない。
- 仕事のタスクは会社の Notion が正本。ここへ写さない。お客様の資料、会社の PowerPoint・PDF の実物をリポジトリに入れない。試験は `tests/fixtures` の架空の会社で行う。

## 進め方

- イシューの受け入れ条件から直接始め、型・lint・試験・`pnpm verify` で守る。DB の migration、共有リンクと認証・認可、取り込む HTML の許可リスト、保存の競合、前例のない画面は `architect` を先に使う。`poteto-mode` は、複数の PR にまたがる移行、無人の長時間作業、原因の見立てが2回外れた不具合だけに使う。
- 1件の進め方は `docs/harness/request-procedure.md`。
- pstack やスキルの原文より、このファイルとユーザー・実行環境の上位指示を優先する。原文の固定モデル・専用agent・自動マージ例は、その環境での利用可否や操作許可を意味しない。
- スキルの導入は、そのスキルの対話・評価・UI変更を開始する指示ではない。
- 同名のスキルは `.agents/skills`（pstack）を `.cursor/skills` より優先する。
- 依頼された実装・検証と、それに起因する修正まで進める。結果を変える未確定の判断や未許可の不可逆操作だけ確認し、独立した作業は続ける。PR のマージを待たずに次の成果へ進んでよい。
- サブエージェントは依頼・実行環境の条件を満たし、独立した担当範囲が有益な時だけ使う。
- 既存コード、設定、テストを先に読み、依頼範囲外の整理を追加しない。
- 認証・認可・外部入力・秘密情報の変更は `security-review` で該当する境界を確認する。
- pstack 資産は上流更新の代わりにハッシュだけを変更しない。

## Git and GitHub workflow

- 独立していない変更を並列化せず、同じファイルを複数担当で同時更新しない。
- コミットは Conventional Commits を基本にし、関連する Linear イシュー ID を含める。例: `feat: 表の列幅を変えられるようにする (HIRANO-123)`。
- PR テンプレートの項目を埋める。受け入れ条件をすべて満たす PR だけ、タイトルに `(HIRANO-123)` を書く（マージで自動的に Done になる）。条件が残るときはタイトルに入れず、本文に `Part of HIRANO-123` と書く。マージ後に状態を読み戻す。
- Claude は、`docs/github.md` のレビューを終えて `CI result` が緑の自分の PR を squash でマージする。main への直接 push と force push はしない。push 前のフックを回避しない。

## Implementation and verification

- 根本原因を直す。不透明なフラグや型の強制で症状を隠さない。意図は名前と型で、制約は lint・型・テストで表す。
- 変更後に `pnpm verify` を自分で実行し、出力を根拠に報告する。画面・API・利用者の操作を変えたら `pnpm drive` でも確かめ、証跡を PR に載せる。エッジケースと異常系はテストで示す。
- 同じ指摘やミスが2回目になったら、注意書きを足さず `mistake-to-rule` で lint・型・`harness.config.json` のルールにする。台帳は `docs/harness/mistakes.md`。
- token 等の秘密情報をリポジトリへ保存しない。

## Agent skills

- Issue tracker: Linear。`docs/agents/issue-tracker.md`。
- Triage labels: `docs/agents/triage-labels.md`。
- Domain docs: `docs/agents/domain.md`。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
