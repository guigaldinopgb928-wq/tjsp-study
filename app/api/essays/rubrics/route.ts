import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { getAuthorizedAdmin, apiError } from "@/lib/server/study-api";
import { learningError } from "@/lib/server/learning-support";

const rubricInput = z.object({
  version: z.string().trim().min(2).max(120), title: z.string().trim().min(2).max(255), documentId: z.string().uuid(),
  pageStart: z.number().int().positive(), pageEnd: z.number().int().positive(), sourceExcerpt: z.string().trim().min(30).max(30000),
  criteria: z.array(z.object({ id: z.string().regex(/^[a-z0-9_-]{1,80}$/), label: z.string().trim().min(1).max(255), description: z.string().trim().min(1).max(6000), max_score: z.number().positive().max(1000).nullable() }).strict()).min(1).max(20),
  scoringMode: z.enum(["weighted", "holistic"]).default("weighted"),
  maxScore: z.number().positive().max(20000), verifiedAgainstSource: z.literal(true),
}).strict().refine((value) => value.pageEnd >= value.pageStart && value.pageEnd - value.pageStart <= 20)
  .refine((value) => value.scoringMode === "holistic" ? value.criteria.every((item) => item.max_score === null) : value.criteria.every((item) => item.max_score !== null) && Math.abs(value.criteria.reduce((sum, item) => sum + (item.max_score ?? 0), 0) - value.maxScore) < 0.001)
  .refine((value) => new Set(value.criteria.map((item) => item.id)).size === value.criteria.length);

function normalized(text: string) { return text.replace(/\s+/gu, " ").trim(); }
export async function POST(request: NextRequest) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  const parsed = rubricInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError("Informe uma rubrica versionada, páginas, critérios com pontuações consistentes e confirmação de conferência com o edital.", 422, "invalid_rubric");
  const input = parsed.data;
  try {
    const [documents] = await access.db.query<RowDataPacket[]>("SELECT a.sha256 FROM source_documents d JOIN source_assets a ON a.document_id = d.id WHERE d.id = ? AND d.source_type = 'edital'", [input.documentId]);
    if (!documents.length) return apiError("A fonte precisa ser um edital cadastrado no acervo privado.", 409, "edital_required");
    const [pages] = await access.db.query<RowDataPacket[]>("SELECT body_text, extraction_status FROM source_pages WHERE document_id = ? AND page_number BETWEEN ? AND ? ORDER BY page_number", [input.documentId, input.pageStart, input.pageEnd]);
    if (pages.length !== input.pageEnd - input.pageStart + 1 || pages.some((page) => page.extraction_status !== "extraido")) return apiError("As páginas do edital precisam estar extraídas e conferíveis.", 409, "rubric_source_unreadable");
    const sourceText = normalized(pages.map((page) => page.body_text).join(" "));
    if (!sourceText.includes(normalized(input.sourceExcerpt))) return apiError("O trecho informado não corresponde às páginas indicadas do edital.", 422, "rubric_source_mismatch");
    const [existing] = await access.db.query<RowDataPacket[]>("SELECT id FROM essay_rubrics WHERE version = ?", [input.version]);
    if (existing.length) return apiError("Essa versão já existe. Cadastre outro identificador para preservar o histórico.", 409, "rubric_version_exists");
    const id = randomUUID();
    await access.db.query("INSERT INTO essay_rubrics (id, version, title, source_document_id, source_page_start, source_page_end, source_excerpt, source_sha256, criteria_json, max_score, verified_by, scoring_mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [id, input.version, input.title, input.documentId, input.pageStart, input.pageEnd, input.sourceExcerpt, documents[0].sha256, JSON.stringify(input.criteria), input.maxScore, access.userId, input.scoringMode]);
    return NextResponse.json({ id, version: input.version, verifiedByUser: true }, { status: 201 });
  } catch (error) { return learningError(error); }
}
