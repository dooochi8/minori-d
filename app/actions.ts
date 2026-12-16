"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/session";
import { setArchived } from "@/lib/deck/store";

/** アーカイブする・戻す。Server Action でも、ここでログインと持ち主を確かめる */
export async function setDeckArchived(id: string, archived: boolean): Promise<{ ok: boolean }> {
  const user = await getCurrentUser();
  if (!user || typeof id !== "string") return { ok: false };
  const ok = await setArchived(user.id, id, archived === true);
  revalidatePath("/");
  return { ok };
}
