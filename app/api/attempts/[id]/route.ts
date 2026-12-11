import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { apiError, getAuthorizedAdmin } from "@/lib/server/study-api";
import { attachOptions, type QuestionRow } from "@/lib/server/internal-questions";

export const dynamic = "force-dynamic";

type AttemptRow = RowDataPacket & { id: string; exam_id: string | null; mode: string; status: string; started_at: Date | string; deadline_at: Date | string | null; time_limit_seconds: number | null; question_count: number; submitted_at: Date | string | null };
type ItemRow = QuestionRow & { position: number; question_id: string; discipline_name: string | null };

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const access = await getAuthorizedAdmin();
  if (access.response) return access.response;
  const { id } = await context.params;
  try {
    const [attemptRows] = await access.db.query<AttemptRow[]>("SELECT id, exam_id, mode, status, started_at, deadline_at, time_limit_seconds, question_count, submitted_at FROM attempts WHERE id = ? AND user_id = ? LIMIT 1", [id, access.userId]);
    const attempt = attemptRows[0];
    if (!attempt) return apiError("Tentativa não encontrada.", 404, "attempt_not_found");
    const [itemRows] = await access.db.query<ItemRow[]>(`SELECT ai.position, ai.question_id, ai.discipline_name, q.exam_id, q.question_number, q.stem, q.topic_id, q.source_page_number, q.difficulty, q.ingestion_status, q.image_required, e.year, e.exam_code, e.exam_name, sd.source_type, e.booklet_version FROM attempt_items ai INNER JOIN questions q ON q.id = ai.question_id INNER JOIN exam_books e ON e.id = q.exam_id LEFT JOIN source_documents sd ON sd.id = e.source_document_id WHERE ai.attempt_id = ? ORDER BY ai.position`, [id]);
    const [answerRows] = await access.db.query<RowDataPacket[]>("SELECT question_id, selected_letter, response_seconds, confirmed_at, feedback_correct_letter, feedback_key_official, is_correct FROM attempt_answers WHERE attempt_id = ?", [id]);
    const answers = answerRows.map(answer => ({ question_id: answer.question_id, selected_letter: answer.selected_letter, response_seconds: answer.response_seconds, ...(answer.confirmed_at ? { feedback: { questionId: answer.question_id, selectedLetter: answer.selected_letter, correctLetter: answer.feedback_correct_letter, isCorrect: Boolean(answer.is_correct), keySource: Number(answer.feedback_key_official) === 1 ? "oficial" : "editorial", confirmedAt: answer.confirmed_at } } : {}) }));
    const questions = await attachOptions(access.db, itemRows.map((item) => ({ ...item, id: item.question_id })));
    const questionMap = new Map(questions.map((question) => [question.id, question]));
    const remaining = attempt.deadline_at ? Math.max(0, Math.ceil((new Date(attempt.deadline_at).getTime() - Date.now()) / 1000)) : null;
    return NextResponse.json({ attempt: { ...attempt, remaining_seconds: remaining }, items: itemRows.map((item) => ({ position: item.position, question_id: item.question_id, discipline_name: item.discipline_name, questions: questionMap.get(item.question_id) ?? null })), answers });
  } catch {
    return apiError("Não foi possível reidratar a tentativa no banco interno.", 500, "attempt_items_query_failed");
  }
}
