"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/session";
import { setArchived } from "@/lib/deck/store";
import { disconnect } from "@/lib/mcp/access";
import { createShareLink, getShareStatus, revokeShareLinks } from "@/lib/deck/share";

/** アーカイブする・戻す。Server Action でも、ここでログインと持ち主を確かめる */
export async function setDeckArchived(id: string, archived: boolean): Promise<{ ok: boolean }> {
  const user = await getCurrentUser();
  if (!user || typeof id !== "string") return { ok: false };
  const ok = await setArchived(user.id, id, archived === true);
  revalidatePath("/");
  return { ok };
}

/** 共有の状態（持ち主だけ） */
export async function shareStatus(id: string) {
  const user = await getCurrentUser();
  if (!user || typeof id !== "string") return null;
  const status = await getShareStatus(user.id, id);
  return status?.active ? { active: true as const, expiresAt: status.expiresAt.toISOString() } : status;
}

/** 共有リンクを作る（作り直す）。URL の全部を見せるのはこの返事のときだけ */
export async function createShare(id: string) {
  const user = await getCurrentUser();
  if (!user || typeof id !== "string") return null;
  const link = await createShareLink(user.id, id);
  if (!link) return null;
  return { path: `/s/${link.token}`, expiresAt: link.expiresAt.toISOString() };
}

/** 自分だけに戻す */
export async function revokeShare(id: string) {
  const user = await getCurrentUser();
  if (!user || typeof id !== "string") return { ok: false };
  return { ok: await revokeShareLinks(user.id, id) };
}

export async function disconnectClient(clientId: string): Promise<{ ok: boolean }> {
  const user = await getCurrentUser();
  if (!user || typeof clientId !== "string") return { ok: false };
  await disconnect(user.id, clientId);
  return { ok: true };
}
