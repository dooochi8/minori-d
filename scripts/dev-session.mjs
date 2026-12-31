// 手元の確かめ用：許可リストの最初のメールでユーザーとセッションを DB に作り、署名つきのクッキーの値を出す。
// 使い方: node --env-file=.env.local scripts/dev-session.mjs
// 出た値を SESSION_COOKIE に入れて scripts/check-step1.cjs・check-step2.cjs を動かす。
import { allowedEmails, sessionFor } from "./session.mjs";

console.log((await sessionFor(allowedEmails[0])).cookie);
