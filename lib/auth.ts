import { createHash, randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import type { RowDataPacket } from "mysql2";
import { dbQuery, getDb, hasDatabaseConfig } from "@/lib/db";

const SESSION_COOKIE = "tjsp_study_session";
const FALLBACK_OWNER_ID = "00000000-0000-0000-0000-000000000001";

type InternalUser = { id: string; email: string | null };
export type PrivateAccessResult =
  | { status: "not_configured" }
  | { status: "unauthenticated" }
  | { status: "forbidden"; user: InternalUser }
  | { status: "authenticated"; user: InternalUser };

type SessionRow = RowDataPacket & { id: string; user_id: string; email: string | null; expires_at: Date | string };

export function getOwnerIdentity() {
  return {
    id: process.env.TJSP_ALLOWED_USER_ID?.trim() || FALLBACK_OWNER_ID,
    email: process.env.TJSP_ALLOWED_USER_EMAIL?.trim().toLowerCase() || null,
  };
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function ensureInternalOwner() {
  const db = getDb();
  if (!db) throw new Error("DATABASE_URL não configurada");
  const owner = getOwnerIdentity();
  await dbQuery(`INSERT INTO profiles (id, email, display_name) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE email = COALESCE(VALUES(email), email)`, [owner.id, owner.email, owner.email ? owner.email.split("@")[0] : "Gui"]);
  return owner;
}

export async function createInternalSession() {
  const owner = await ensureInternalOwner();
  const token = randomBytes(32).toString("hex");
  await dbQuery(`INSERT INTO app_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 30 DAY))`, [randomUUID(), owner.id, hashToken(token)]);
  return { token, user: owner };
}

export async function clearInternalSession(token: string | undefined) {
  if (!token || !hasDatabaseConfig()) return;
  await dbQuery("DELETE FROM app_sessions WHERE token_hash = ?", [hashToken(token)]);
}

export async function getPrivateAccess(): Promise<PrivateAccessResult> {
  if (!hasDatabaseConfig()) return { status: "not_configured" };
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return { status: "unauthenticated" };
  }
  if (!/^[a-f0-9]{64}$/.test(token)) return { status: "unauthenticated" };
  try {
    const rows = await dbQuery<SessionRow[]>(`SELECT s.id, s.user_id, s.expires_at, p.email FROM app_sessions s INNER JOIN profiles p ON p.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP(3) LIMIT 1`, [hashToken(token)]);
    const session = rows[0];
    if (!session) return { status: "unauthenticated" };
    const owner = getOwnerIdentity();
    const user = { id: session.user_id, email: session.email };
    if (session.user_id !== owner.id) return { status: "forbidden", user };
    return { status: "authenticated", user };
  } catch {
    return { status: "not_configured" };
  }
}

export { SESSION_COOKIE };
