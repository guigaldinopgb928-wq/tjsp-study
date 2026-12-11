import { NextRequest, NextResponse } from "next/server";
import { clearInternalSession, SESSION_COOKIE } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  await clearInternalSession(request.cookies.get(SESSION_COOKIE)?.value);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, secure: request.headers.get("x-forwarded-proto") === "https", sameSite: "lax", path: "/", maxAge: 0 });
  return response;
}
