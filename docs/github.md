# PR・CI・レビュー・マージ

対象は GitHub `dooochi8/minori-d`。実行手順の入口は [github-workflow](../.agents/skills/github-workflow/SKILL.md)、実装イシューは [Linear手順](linear.md)。

## CI

`.github/workflows/ci.yml` が、PR の毎回の push（Draft 中と、積み重ねた PR を含む）と main への push で動く。ジョブは `CI result` の1つで、`pnpm verify` と同じ検査を順に回す。途中の検査が落ちても残りの結果を出す。

- 「CI 緑」は、最新のコミットで `CI result` が成功していること。
- このリポジトリは公開なので、標準のランナーは無料で、Actions の無料枠は減らない。ランナーは `ubuntu-latest` だけを使う。大きいランナーは公開でも有料なので使わない。ジョブは、この規模なら1つで足りるので分けない。
- ブラウザの通し確認（`pnpm drive`）は CI に入れていない。手元かクラウドセッションで回し、結果を PR に貼る。
- 競合のある PR では CI が始まらない。競合を解消して push する。
- 支払いや runner が原因の失敗は直そうとせず、PR に書いて本人に知らせる。

## レビュー

PR は Draft で出し、Draft のまま次のレビューを行う。minori_v2 と同じ基準（本人の決定、2026-12-31）。指摘は Low・Nit も含めてすべて根拠と照合する。採用したものは同じブランチの追加コミットで直し、採らないものは理由を PR に残す。

1. すべての PR：[thermos](../.agents/skills/thermos/SKILL.md) の自己レビュー（thermo-nuclear-review と code-quality の2観点）。
2. すべての PR：Agent ツールで `model` に `opus` を指定したサブエージェントのレビュー。差分、イシューの受け入れ条件と対象外、関係する規約を渡し、読み取りだけで指摘を返させる。
3. 認証・認可・外部入力・秘密情報に触れる PR：[security-review](../.agents/skills/security-review/SKILL.md) も行う。共有リンクと、取り込む HTML・ファイルもここに入る。

`opus` を指定できない環境では、別のモデルで代えずに「未実施」と PR と Linear のイシューに書く。エージェントのレビューは人のレビューの代わりに数えない。セッションと同じモデルなら「同一モデルの独立レビュー」と報告し、別モデルのレビューとは呼ばない。Codex の自動コメント（失敗や上限の知らせ）はレビューの結果として扱わず、待たない。

## マージ

所有者の決定（2026-12-31）で、Claude は自分の PR を、次の条件を満たしたら squash でマージする。順番を入れ替えない。

1. Draft で PR を作る。
2. Draft のまま、上の「レビュー」を行う。
3. 指摘を Low・Nit まで直す。採らない指摘は理由を PR に残す。
4. 直したあと `pnpm verify`（画面・API・利用者の操作を変えたら `pnpm drive` も）をやり直し、終了コードと件数を PR 本文に書く。
5. Draft を外す。
6. 最新コミットの `CI result` が緑になったら、squash でマージする。

そのほかの決まり：

- Draft を外したあとに直したら（CI の失敗、競合の解消を含む）、手順4の `pnpm verify` と `pnpm drive` からやり直す。`pnpm drive` は CI に入っていないので、CI の緑だけでは足りない。判定に使うのは、最後の push のコミットの `CI result`。
- レビューが1つでも未実施なら条件を満たさない。Draft のまま残し、欠けた条件を PR に書く。
- 仕様・範囲・優先度の判断や、本人の確認が要る PR は、論点と選択肢を書いて止まる。
- 積み重ねた PR は、下の PR がマージされ、base が main になってから進める。
- CI が落ちたら原因を読んで直す。支払いや runner など、コードと関係のない失敗は直そうとせず知らせる。
- 自動マージの予約は使わない。このリポジトリでは無効で、main に必須チェックもないので、緑を見てからマージする。
- マージした変更を戻すときも、revert の PR を同じ手順で出し、Linear のイシューを In Progress に戻す。
- main への直接 push と force push はしない。リポジトリの設定は変えない。本番の DB への migration、デプロイ、費用のかかる操作は、マージとは別に本人の承認が要る。

クラウドセッションでは `gh api` の REST を使う。`<head>` は `CI result` が緑だったコミットの SHA。

```bash
gh api repos/dooochi8/minori-d/pulls -f title="feat: 成果 (HIRANO-123)" -f head=<ブランチ> -f base=main -F draft=true -F body=@/tmp/pr.md
gh api -X POST repos/dooochi8/minori-d/pulls/N/ccr/ready_for_review
gh api -X PUT repos/dooochi8/minori-d/pulls/N/merge -f merge_method=squash -f sha=<head> -f commit_title="feat: 成果 (HIRANO-123) (#N)" -F commit_message=@/tmp/merge.txt
```

## 積み重ねた PR の追従

下の PR が squash でマージされたら、上の PR のブランチへ main を通常の merge で取り込む。rebase と force push はしない。

main の tree が下の PR の最終コミットの tree と同じで、上のブランチがその最終コミットを含むときは、中身はもう入っているので `git merge -s ours origin/main` でつなぐ。前後で tree が同じことを確かめてから push する。

```bash
git rev-parse origin/main^{tree} <下の PR の最終コミット>^{tree}
git merge-base --is-ancestor <下の PR の最終コミット> HEAD
```

どちらかを満たさないときは、普通に merge して競合を見て直す。最後に、上の PR の base を main に変える。

## 検証成果物

| 成果物 | いつ付けるか | 形 |
|---|---|---|
| テスト結果 | すべての PR | コマンド、終了コード、テスト件数 |
| 操作の結果 | 画面・API・利用者の操作に関わる PR | `pnpm drive` の `summary.md` の表 |
| スクリーンショット | 画面を変える PR | 変更前と後 |
| 状態遷移図 | 状態や画面遷移を変える PR | Mermaid |

該当しない項目は「なし（理由）」と書く。証跡のファイルは Git に入れない（`.artifacts/` は無視設定済み）。
