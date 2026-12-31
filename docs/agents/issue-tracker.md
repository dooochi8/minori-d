# Issue tracker: Linear

このリポジトリの実装イシューは Linear にある。ワークスペース `dooochi`、チーム `hirano`（キー `HIRANO`）、プロジェクト `minori space`。手順と状態の意味は [Linear手順](../linear.md) が正本で、ここは engineering スキル向けの読み替えだけを書く。

**PRs as a request surface: no.**

- 道具：Linear MCP を使う。イシューの操作に `gh issue` は使わない。新しい実装 GitHub Issue は作らない。
- 起票（publish to the issue tracker）：プロジェクト `minori space` で同じ成果のイシューを探し、なければ1成果1件で作る。spec は親イシュー、実装チケットは子イシューにし、依存は blocked by の関係で表す。作成後に読み戻す。
- 取得（fetch the relevant ticket）：`HIRANO-123` の形の ID で本文とコメントを読む。
- 閉じる（close）：実装は、受け入れ条件をすべて満たす PR のマージで Done になる。決めるだけのチケットは、答えをコメントしてから Done にする。範囲外は理由をコメントして Canceled にする。削除しない。
- `wayfinder`：地図は `wayfinder:map` ラベルの親イシュー、子は `wayfinder:<種類>` ラベルの子イシュー。`research/<name>` ブランチは作らず、結果はコメントに残す。
