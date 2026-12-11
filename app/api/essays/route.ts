import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { getAuthorizedAdmin, apiError } from "@/lib/server/study-api";
import { createEssay, essayInput } from "@/lib/server/essays";
import { learningError } from "@/lib/server/learning-support";
import { aiConfiguration } from "@/lib/server/ai-provider";

export const dynamic = "force-dynamic";
export async function GET() {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  try {
    const [[essays], [rubrics]] = await Promise.all([
      access.db.query<RowDataPacket[]>("SELECT e.id, e.prompt_title, e.theme, e.submitted_at, COUNT(v.id) AS version_count FROM essays e JOIN essay_versions v ON v.essay_id = e.id WHERE e.user_id = ? GROUP BY e.id, e.prompt_title, e.theme, e.submitted_at ORDER BY e.submitted_at DESC LIMIT 100", [access.userId]),
      access.db.query<RowDataPacket[]>("SELECT r.id, r.version, r.title, r.max_score, r.scoring_mode, r.source_document_id, r.source_page_start, r.source_page_end FROM essay_rubrics r JOIN source_documents d ON d.id = r.source_document_id JOIN source_assets a ON a.document_id = d.id WHERE r.verified_by = ? AND d.source_type = 'edital' AND a.sha256 = r.source_sha256 ORDER BY r.verified_at DESC", [access.userId]),
    ]);
    return NextResponse.json({ essays, rubrics, aiConfigured: aiConfiguration().configured });
  } catch (error) { return learningError(error); }
}
export async function POST(request: NextRequest) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  const parsed = essayInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError("Informe título e texto da redação (até 30.000 caracteres).", 422, "invalid_essay_input");
  try { return NextResponse.json(await createEssay(access.db, access.userId, parsed.data), { status: 201 }); }
  catch (error) { return learningError(error); }
}
