import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./index";
import { isAllowed } from "./allowlist";

export type CurrentUser = { id: string; name: string; email: string };

/**
 * いまログインしているユーザー。ログインしていない・許可リストにないときは null。
 * 守るページ・Route Handler・Server Action のそれぞれで、これを呼んで確かめる（proxy.ts だけに頼らない）。
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const result = await auth.api.getSession({ headers: await headers() });
  if (!result) return null;
  const { user } = result;
  if (!isAllowed(user.email, user.emailVerified)) return null;
  return { id: user.id, name: user.name, email: user.email };
}

/** ページ用：ログインしていなければログイン画面へ */
export async function requireUser(nextPath = "/"): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return user;
}
