import { NextResponse } from "next/server";
export async function POST() {
  return NextResponse.json({ error: { code: "bootstrap_disabled", message: "Entre com sua senha em /login." } }, { status: 403 });
}
