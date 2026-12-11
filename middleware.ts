import { NextResponse, type NextRequest } from "next/server";
export function middleware(request: NextRequest) {
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    const origin = request.headers.get("origin");
    const expected = process.env.APP_ORIGIN || request.nextUrl.origin;
    if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== expected)) {
      return NextResponse.json({ error: { code: "cross_origin_denied", message: "Origem da requisição não autorizada." } }, { status: 403 });
    }
  }
  const response = NextResponse.next();
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "same-origin");
  return response;
}
export const config = { matcher: ["/api/:path*"] };
