import { NextRequest, NextResponse } from "next/server";
import { apiError, getAuthorizedAdmin } from "@/lib/server/study-api";
import { loadExamCatalog, loadPracticeSources } from "@/lib/server/internal-questions";

export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const access = await getAuthorizedAdmin();
  if (access.response) return access.response;
  try { return NextResponse.json({ exams: request.nextUrl.searchParams.get("catalog") === "practice" ? await loadPracticeSources(access.db, { cache: true }) : await loadExamCatalog(access.db, { cache: true }) }); }
  catch { return apiError("Não foi possível consultar as provas do banco interno; verifique se as migrations foram aplicadas.", 500, "exams_query_failed"); }
}
