import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { createInternalSession, SESSION_COOKIE } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { verifyPassword } from "@/lib/server/password";
import { apiError } from "@/lib/server/study-api";

export const dynamic = "force-dynamic";
export async function POST(request: NextRequest) {
  const hash = process.env.TJSP_PASSWORD_HASH?.trim();
  if (!hash) return apiError("Configure a senha privada no servidor antes de entrar.", 503, "login_not_configured");
  let password: unknown;
  try {
    const text = await request.text();
    if (text.length > 2048) return apiError("Requisição muito grande.", 413);
    password = JSON.parse(text).password;
  } catch { return apiError("Informe a senha.", 422); }
  if (typeof password !== "string" || password.length > 256) return apiError("Informe uma senha válida.", 422);
  try {
    // Persistent limit for this single-owner application; forwarded IPs are not trusted.
    const permitted = await withTransaction(async (db) => {
      await db.query("INSERT IGNORE INTO login_limits (identity_key) VALUES ('owner')");
      const [rows] = await db.query<RowDataPacket[]>("SELECT attempts, window_start FROM login_limits WHERE identity_key = 'owner' FOR UPDATE");
      const reset = Date.now() - new Date(rows[0].window_start).getTime() >= 15 * 60_000;
      if (!reset && Number(rows[0].attempts) >= 10) return false;
      await db.query("UPDATE login_limits SET attempts = ?, window_start = ? WHERE identity_key = 'owner'", [reset ? 1 : Number(rows[0].attempts) + 1, reset ? new Date() : rows[0].window_start]);
      return true;
    });
    if (!permitted) return apiError("Muitas tentativas. Aguarde 15 minutos e tente novamente.", 429, "login_rate_limited");
    if (!await verifyPassword(password, hash)) return apiError("Senha incorreta.", 401, "invalid_credentials");
    const session = await createInternalSession();
    const secure = process.env.APP_ORIGIN?.startsWith("https://") || request.nextUrl.protocol === "https:";
    const response = NextResponse.json({ ok: true });
    response.cookies.set(SESSION_COOKIE, session.token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
    return response;
  } catch { return apiError("O banco privado está indisponível. Verifique a configuração.", 503, "login_unavailable"); }
}
