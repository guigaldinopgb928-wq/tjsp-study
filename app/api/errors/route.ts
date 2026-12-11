import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { apiError, getAuthorizedAdmin } from "@/lib/server/study-api";
import { attachOptions, validAnswerKeySql, type QuestionRow } from "@/lib/server/internal-questions";

type ErrorRow = QuestionRow & {
  queue_id: string; selected_letter: string | null; times_wrong: number;
  next_review_at: Date | string; last_reviewed_at: Date | string | null;
  status: string; consecutive_correct: number;
};

export const dynamic = "force-dynamic";
export async function GET() {
  const access = await getAuthorizedAdmin();
  if (access.response) return access.response;
  try {
    // Return every active error; a silent cap hides later errors and prevents review.
    const [rows] = await access.db.query<ErrorRow[]>(`SELECT eq.id AS queue_id, q.id, q.exam_id, q.question_number, q.stem, q.topic_id, q.source_page_number, q.difficulty, q.ingestion_status, q.image_required, e.year, e.exam_code, e.exam_name, sd.source_type, e.booklet_version, (SELECT aa.selected_letter FROM attempt_answers aa INNER JOIN attempts at ON at.id = aa.attempt_id WHERE aa.question_id = q.id AND (aa.is_correct = 0 OR aa.selected_letter IS NULL) AND at.user_id = ? AND (at.status = 'corrigido' OR aa.confirmed_at IS NOT NULL) ORDER BY aa.submitted_at DESC LIMIT 1) AS selected_letter, eq.times_wrong, eq.next_review_at, eq.last_reviewed_at, eq.status, eq.consecutive_correct FROM error_queue eq INNER JOIN questions q ON q.id = eq.question_id INNER JOIN exam_books e ON e.id = q.exam_id LEFT JOIN source_documents sd ON sd.id = e.source_document_id WHERE eq.user_id = ? AND eq.status <> 'arquivado' AND EXISTS (SELECT 1 FROM attempt_items ai INNER JOIN attempts a ON a.id = ai.attempt_id LEFT JOIN attempt_answers checked ON checked.attempt_id = a.id AND checked.question_id = ai.question_id WHERE ai.question_id = q.id AND a.user_id = eq.user_id AND (a.status = 'corrigido' OR checked.confirmed_at IS NOT NULL)) ORDER BY eq.next_review_at ASC, eq.times_wrong DESC, q.question_number ASC`, [access.userId, access.userId]);
    // TiDB rejects subqueries in JOIN ON; keep errors even when their key is no longer valid.
    const ids = rows.map((row) => row.id);
    const placeholders = ids.map(() => "?").join(",");
    const [keys] = ids.length ? await access.db.query<RowDataPacket[]>(`SELECT ak.question_id, ak.correct_letter, ak.is_official FROM answer_keys ak INNER JOIN questions q ON q.id = ak.question_id INNER JOIN exam_books e ON e.id = q.exam_id WHERE ak.question_id IN (${placeholders}) AND ${validAnswerKeySql}`, ids) : [[]];
    const keyMap = new Map(keys.map((key) => [key.question_id, key]));
    const keyedRows = rows.map((row) => ({ ...row, correct_letter: keyMap.get(row.id)?.correct_letter ?? null, is_official: keyMap.get(row.id)?.is_official ?? null }));
    const questions = await attachOptions(access.db, rows);
    const questionMap = new Map(questions.map((question) => [question.id, question]));
    return NextResponse.json({ errors: keyedRows.map((row) => ({ id: row.queue_id, question_id: row.id, question_number: row.question_number, stem: questionMap.get(row.id)?.stem ?? row.stem, exam_year: row.year, exam_name: row.exam_name, source_type: row.source_type, key_source: row.correct_letter ? Number(row.is_official) === 1 ? "oficial" : "editorial" : null, options: questionMap.get(row.id)?.question_options ?? [], source_pages: questionMap.get(row.id)?.source_pages ?? [], selected_letter: row.selected_letter, correct_letter: row.correct_letter, times_wrong: Number(row.times_wrong), next_review_at: row.next_review_at, last_reviewed_at: row.last_reviewed_at, status: row.status, consecutive_correct: Number(row.consecutive_correct) })) });
  } catch { return apiError("Não foi possível consultar o caderno de erros.", 500, "errors_query_failed"); }
}

