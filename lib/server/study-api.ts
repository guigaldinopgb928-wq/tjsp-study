import { NextResponse } from "next/server";
import { getPrivateAccess } from "@/lib/auth";
import { getDb } from "@/lib/db";

export function apiError(message: string, status: number, code = "api_error") {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function getAuthorizedAdmin() {
  const access = await getPrivateAccess();
  if (access.status === "unauthenticated") return { response: apiError("Sessão não autenticada.", 401, "unauthenticated") };
  if (access.status === "forbidden") return { response: apiError("Usuário não autorizado.", 403, "forbidden") };
  if (access.status === "not_configured") return { response: apiError("Banco interno ou identidade privada não configurados.", 503, "private_environment_not_configured") };
  const db = getDb();
  if (!db) return { response: apiError("Banco interno indisponível no servidor.", 503, "internal_database_unavailable") };
  return { userId: access.user.id, db };
}

export function seededShuffle<T>(items: T[], seed: string) {
  let value = [...seed].reduce((acc, char) => (acc * 31 + char.charCodeAt(0)) >>> 0, 7);
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    value = (value * 1664525 + 1013904223) >>> 0;
    const j = value % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function parsePositiveInt(value: string | null, fallback: number, max: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, max) : fallback;
}
