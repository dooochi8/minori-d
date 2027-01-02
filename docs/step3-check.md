# Step 3 の確かめ方の記録（2026-12-16）

Better Auth 1.7.30・Drizzle ORM 0.45.4・@libsql/client 0.18.0（手元のファイル DB）。Google の鍵はダミーなので、Google との行き来は試していない。`scripts/check-step3.mjs` で 23 項目すべて PASS。Step 1（45 項目）・Step 2（27 項目）も、ログインした状態で全部 PASS のまま。

- PASS ログインなしで / → ログイン画面 http://localhost:3123/login?next=%2F
- PASS ログインなしで /present → ログイン画面 http://localhost:3123/login?next=%2Fpresent
- PASS ログインなしで /deck/abc → ログイン画面 http://localhost:3123/login?next=%2Fdeck%2Fabc
- PASS ログインなしの返事に資料の中身がない 
- PASS ログインなしのセッション API は null null
- PASS 偽のクッキーでも資料の中身は返らない 
- PASS 偽のクッキーはログイン画面へ 
- PASS 許可リストにないアカウント：資料の中身は返らない 
- PASS 許可リストにないアカウント：ログイン画面へ 
- PASS メールが確認されていないアカウント：資料の中身は返らない 
- PASS メールが確認されていないアカウント：ログイン画面へ 
- PASS 許可されたアカウントで資料が見える 
- PASS アカウントのメニューにメール 
- PASS next=/deck/abc の戻り先は /deck/abc 200 /deck/abc
- PASS next=https://evil.example.com/ の戻り先は / 200 /
- PASS next=//evil.example.com/ の戻り先は / 200 /
- PASS next=/\evil.example.com の戻り先は / 200 /
- PASS next=/settings の戻り先は / 200 /
- PASS next=javascript:alert(1) の戻り先は / 200 /
- PASS ログアウトでログイン画面へ 
- PASS ログアウトのあとにもう一度開くとログイン画面 
- PASS ログアウトのあとは資料の中身が返らない 
- PASS 許可されないときは「入れません」と出す 

## 作りのメモ

- 許可リストの照合は 3 か所：ユーザーを作る前（Better Auth の `databaseHooks.user.create.before`）、セッションを作る前（`session.create.before`）、各ページでセッションを読むとき（`lib/auth/session.ts`）。どれも「確認済みのメール」かつ「`ALLOWED_EMAILS` にある」ときだけ通す
- ログイン画面に回すのも、中身の確認も、各ページの `requireUser` がする（2027-01-02 に `proxy.ts` をやめた。Cloudflare 用のアダプターでは、Next.js 16 の `proxy.ts` がまだ試験的な対応のため）
- ページは、ログインを確かめてから返事を始める。ログインなし・偽のクッキーで、返事の HTML に資料の文字が入らないことを確かめた
- 確かめていないこと：Google での実際のログイン、Cloudflare と Turso の実環境での動作（鍵と設定ができてから）
