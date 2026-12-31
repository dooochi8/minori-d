# Issue tracker: GitHub Issues

このリポジトリの実装イシューは GitHub Issues（`dooochi8/minori-d`）にある。手順の正本は [Issue手順](../issues.md) で、ここは engineering スキル向けの読み替えだけを書く。

**PRs as a request surface: no.**

- 起票（publish to the issue tracker）：同じ成果の Issue を探し、なければ1成果1件で作る。spec は親の Issue にし、チケットの本文から番号で結ぶ。依存は本文に `Blocked by #N` と書く。作成後に読み戻す。
- 取得（fetch the relevant ticket）：`gh api repos/dooochi8/minori-d/issues/N` と `…/issues/N/comments`。
- 閉じる（close）：実装は、受け入れ条件をすべて満たす PR のマージで閉じる。決めるだけのチケットは、答えをコメントしてから閉じる。範囲外は理由をコメントして not planned で閉じる。削除しない。
- `wayfinder`：地図は `wayfinder:map` ラベルの親 Issue、子は `wayfinder:<種類>` ラベルの Issue。`research/<name>` ブランチは作らず、結果は Issue のコメントに残す。
