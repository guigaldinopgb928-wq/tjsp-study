import { NextResponse } from "next/server";
import { getAuthorizedAdmin } from "@/lib/server/study-api";
import { aiBudgetStatus, AiBudgetError } from "@/lib/server/ai-budget";

export const dynamic = "force-dynamic";
export async function GET() {
  const access = await getAuthorizedAdmin();
  if (access.response) return access.response;
  try { return NextResponse.json(await aiBudgetStatus(), { headers: { "Cache-Control": "private, no-store" } }); }
  catch (error) {
    return NextResponse.json({ error: { message: error instanceof AiBudgetError ? error.message : "Não foi possível consultar o controle de gastos." } }, { status: error instanceof AiBudgetError ? error.status : 503 });
  }
}
