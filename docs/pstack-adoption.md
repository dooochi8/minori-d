# minori-d の pstack

2026-12-31 に、minori_v2 と同じ pstack 一式を入れました。使い方の入口は [AGENTS.md](../AGENTS.md) の「進め方」で、必要なスキルだけを単独で呼びます。

## 固定した移植元

- [michael-denyer/pstack-claude](https://github.com/michael-denyer/pstack-claude) の version `0.9.188`、commit `843f044e93e711ab78a4dbbf617570ca0873f676`。
- minori_v2 の commit `8707c0eb054dec19e68b0b947d11312d4dc1c18a` から、原文・日本語の入口・実行対応・取り込みと検査のスクリプトを写した。日本語の入口は minori_v2 で書かれたもの。
- 元の作者は Lauren Tan、移植と追加は Michael Denyer、cursor-team-kit 由来と thermos 由来の部分は Cursor。[MIT](third-party/pstack-claude/LICENSE)、[cursor-team-kit の MIT](third-party/pstack-claude/LICENSE-cursor-team-kit)、[thermos の MIT](third-party/pstack-claude/LICENSE-thermos)、[NOTICE](third-party/pstack-claude/NOTICE.md)、[技能別の出典](third-party/pstack-claude/NOTICE-skills.md)。

69スキルと716の原文ファイルを、[manifest](pstack-manifest.json) と [upstream-manifest.json](third-party/pstack-claude/upstream-manifest.json) のハッシュで固定しています。

## minori-d での読み替え

原文の前に [実行対応](../.agents/skills/poteto-mode/references/runtime.md) を読みます。イシューの置き場（Linear）とレビュー・マージの基準は minori_v2 と同じで、違いは Linear のプロジェクト（`minori space`）、CI の作り、実アプリの確認方法（`pnpm drive`）、画面を変える PR に付ける物（スクリーンショットだけで、操作動画は求めない）です。

pstack のプラグイン・hook・専用 agent・グローバル設定は入れていません。担当ごとのモデル設定 `.pstack-models.md` は Git に入れません。

## 実行依存

| 対象 | 必要なもの |
|---|---|
| 同期・ハッシュ・配置の検査 | Bash、Python 3、Node.js |
| `watch-pr`・`ship-pr`・`statechart` などの TypeScript | bun（`statechart` は Java も）。入れていないので動かない |

## 更新

```bash
git clone https://github.com/michael-denyer/pstack-claude /tmp/pstack-claude
python3 scripts/import_pstack.py /tmp/pstack-claude <commit>
bash scripts/sync-skills.sh
python3 scripts/check_pstack.py
```

出力された `SOURCE_DIGEST` と `EXECUTABLES` を、差分を読んだうえで `scripts/check_pstack.py` に写し、`tests/harness/pstack.test.mjs` と `tests/harness/skills.test.mjs` の件数を直します。minori_v2 が先に更新していれば、同じ commit に合わせます。

検査が見るのはファイルと参照の構造だけです。指示の意味や、スキルが自動で呼ばれるかは保証しません。
