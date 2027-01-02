import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { isAllowed } from "@/lib/auth/allowlist";
import { db } from "@/lib/db";
import { oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken, user } from "@/lib/db/schema-auth";
import { clientName } from "./clients";

const claimsSchema = z.object({ sub: z.string().min(1), azp: z.string().min(1), iat: z.number() });

export async function ownerOfToken(claims: unknown): Promise<string | null> {
  const parsed = claimsSchema.safeParse(claims);
  if (!parsed.success) return null;
  const { sub, azp, iat } = parsed.data;
  const [consent] = await db
    .select({ email: user.email, emailVerified: user.emailVerified, since: oauthConsent.createdAt })
    .from(oauthConsent)
    .innerJoin(user, eq(user.id, oauthConsent.userId))
    .where(and(eq(oauthConsent.userId, sub), eq(oauthConsent.clientId, azp)))
    .limit(1);
  if (!consent || !isAllowed(consent.email, consent.emailVerified)) return null;
  const issuedBeforeConsent = iat < Math.floor(consent.since.getTime() / 1000);
  return issuedBeforeConsent ? null : sub;
}

export type Connection = { clientId: string; name: string; since: Date };

export async function listConnections(userId: string): Promise<Connection[]> {
  const rows = await db
    .select({ clientId: oauthConsent.clientId, registered: oauthClient.name, since: oauthConsent.createdAt })
    .from(oauthConsent)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
    .where(eq(oauthConsent.userId, userId))
    .orderBy(desc(oauthConsent.createdAt));
  return rows.map(({ clientId, registered, since }) => ({ clientId, name: clientName(clientId, registered), since }));
}

export async function findClientName(clientId: string): Promise<string | null> {
  const [row] = await db.select({ name: oauthClient.name }).from(oauthClient).where(eq(oauthClient.clientId, clientId)).limit(1);
  return row ? clientName(clientId, row.name) : null;
}

export async function disconnect(userId: string, clientId: string): Promise<void> {
  const granted = (table: typeof oauthAccessToken | typeof oauthRefreshToken | typeof oauthConsent) =>
    and(eq(table.userId, userId), eq(table.clientId, clientId));
  await db.batch([
    db.delete(oauthConsent).where(granted(oauthConsent)),
    db.delete(oauthAccessToken).where(granted(oauthAccessToken)),
    db.delete(oauthRefreshToken).where(granted(oauthRefreshToken)),
  ]);
}
