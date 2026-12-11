import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { getPrivateAccess } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { eligibleQuestionSql } from "@/lib/server/internal-questions";

type DiagnosticPayload = {
  database_connected: boolean;
  authenticated: boolean;
  authorized: boolean;
  schema_ok: boolean;
  openai_key_configured: boolean;
  openai_model_configured: boolean;
  exams_count: number;
  valid_questions_count: number;
  official_keys_count: number;
  eligible_mixed_questions_count: number;
  teacher_links_count: number;
  staged_files_count: number;
  staged_candidates_count: number;
  blockers: string[];
};

function emptyPayload(overrides: Partial<DiagnosticPayload> = {}): DiagnosticPayload {
  return { database_connected: false, authenticated: false, authorized: false, schema_ok: false, openai_key_configured: Boolean(process.env.OPENAI_API_KEY), openai_model_configured: Boolean(process.env.OPENAI_MODEL), exams_count: 0, valid_questions_count: 0, official_keys_count: 0, eligible_mixed_questions_count: 0, teacher_links_count: 0, staged_files_count: 0, staged_candidates_count: 0, blockers: [], ...overrides };
}

export const dynamic = "force-dynamic";

export async function GET() {
  const access = await getPrivateAccess();
  if (access.status === "unauthenticated") return NextResponse.json(emptyPayload({ blockers: ["Sessão interna não autenticada."] }), { status: 401 });
  if (access.status === "forbidden") return NextResponse.json(emptyPayload({ authenticated: true, blockers: ["Usuário autenticado, mas fora da identidade privada."] }), { status: 403 });
  if (access.status === "not_configured") return NextResponse.json(emptyPayload({ blockers: ["Banco interno ou identidade privada não configurados."] }));
  const db = getDb();
  const payload = emptyPayload({ authenticated: true, authorized: true });
  if (!db) return NextResponse.json(payload);
  try {
    const [counts] = await db.query<RowDataPacket[]>(`SELECT (SELECT COUNT(*) FROM exam_books) AS exams_count, (SELECT COUNT(*) FROM questions WHERE ingestion_status IN ('revisado', 'importado')) AS valid_questions_count, (SELECT COUNT(*) FROM answer_keys WHERE is_official = 1) AS official_keys_count, (SELECT COUNT(*) FROM teacher_resources) AS teacher_links_count, (SELECT COUNT(*) FROM staged_files) AS staged_files_count, (SELECT COUNT(*) FROM staging_question_candidates) AS staged_candidates_count, (SELECT COUNT(*) FROM questions q INNER JOIN exam_books e ON e.id = q.exam_id WHERE ${eligibleQuestionSql}) AS eligible_mixed_questions_count`);
    const row = counts[0] ?? {};
    payload.database_connected = true;
    payload.schema_ok = true;
    payload.exams_count = Number(row.exams_count ?? 0);
    payload.valid_questions_count = Number(row.valid_questions_count ?? 0);
    payload.official_keys_count = Number(row.official_keys_count ?? 0);
    payload.eligible_mixed_questions_count = Number(row.eligible_mixed_questions_count ?? 0);
    payload.teacher_links_count = Number(row.teacher_links_count ?? 0);
    payload.staged_files_count = Number(row.staged_files_count ?? 0);
    payload.staged_candidates_count = Number(row.staged_candidates_count ?? 0);
    if (payload.exams_count === 0) payload.blockers.push("Nenhuma prova foi publicada; os materiais permanecem em staging/quarentena.");
    if (!payload.openai_key_configured) payload.blockers.push("OPENAI_API_KEY não configurada no backend.");
    if (!payload.openai_model_configured) payload.blockers.push("OPENAI_MODEL não configurado; o tutor permanece bloqueado.");
    return NextResponse.json(payload);
  } catch {
    return NextResponse.json(emptyPayload({ authenticated: true, authorized: true, blockers: ["Banco interno acessível, mas o schema ainda não está pronto."] }));
  }
}

