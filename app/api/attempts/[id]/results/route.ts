import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { apiError, getAuthorizedAdmin } from "@/lib/server/study-api";
import { attachOptions, validAnswerKeySql, type QuestionRow } from "@/lib/server/internal-questions";

export const dynamic = "force-dynamic";

type AttemptRow = RowDataPacket & { id: string; exam_id: string | null; mode: string; status: string; submitted_at: Date | string | null; duration_seconds: number | null; question_count: number; correct_count: number | null; wrong_count: number | null; blank_count: number | null; score_numeric: number | null; results: string | { official_letters?: Record<string, string>; editorial_letters?: Record<string, string> } | null };
type ItemRow = QuestionRow & { position: number; question_id: string };

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const access = await getAuthorizedAdmin();
  if (access.response) return access.response;
  const { id } = await context.params;
  try {
    const [attemptRows] = await access.db.query<AttemptRow[]>("SELECT id, exam_id, mode, status, submitted_at, duration_seconds, question_count, correct_count, wrong_count, blank_count, score_numeric, results FROM attempts WHERE id = ? AND user_id = ? LIMIT 1", [id, access.userId]);
    const attempt = attemptRows[0];
    if (!attempt) return apiError("Tentativa não encontrada.", 404, "attempt_not_found");
    if (attempt.status !== "corrigido") return apiError("O resultado só é liberado após a submissão.", 409, "result_not_available");
    const [items] = await access.db.query<ItemRow[]>(`SELECT ai.position, ai.question_id, q.exam_id, q.question_number, q.stem, q.topic_id, q.source_page_number, q.difficulty, q.ingestion_status, q.image_required, e.year, e.exam_code, e.exam_name, sd.source_type, e.booklet_version FROM attempt_items ai INNER JOIN questions q ON q.id = ai.question_id INNER JOIN exam_books e ON e.id = q.exam_id LEFT JOIN source_documents sd ON sd.id = e.source_document_id WHERE ai.attempt_id = ? ORDER BY ai.position`, [id]);
    const [answers] = await access.db.query<RowDataPacket[]>("SELECT question_id, selected_letter, is_correct, response_seconds FROM attempt_answers WHERE attempt_id = ?", [id]);
    const ids = items.map((item) => item.question_id);
    const placeholders = ids.map(() => "?").join(",");
    const [keys] = ids.length ? await access.db.query<RowDataPacket[]>(`SELECT ak.question_id, ak.correct_letter, ak.is_official FROM answer_keys ak INNER JOIN questions q ON q.id = ak.question_id INNER JOIN exam_books e ON e.id = q.exam_id WHERE ak.question_id IN (${placeholders}) AND ${validAnswerKeySql}`, ids) : [[]];
    const questions = await attachOptions(access.db, items.map((item) => ({ ...item, id: item.question_id })));
    const questionMap = new Map(questions.map((question) => [question.id, question]));
    const answerMap = new Map(answers.map((answer) => [answer.question_id, answer]));
    const keyMap = new Map(keys.map((key) => [key.question_id, key.correct_letter]));
    const sourceMap = new Map(keys.map((key) => [key.question_id, Number(key.is_official) === 1 ? "oficial" : "editorial"]));
    const snapshot = typeof attempt.results === "string" ? JSON.parse(attempt.results) : attempt.results;
    for (const [source, letters] of [["oficial", snapshot?.official_letters], ["editorial", snapshot?.editorial_letters]] as const) {
      for (const [questionId, letter] of Object.entries(letters ?? {})) if (typeof letter === "string" && /^[A-E]$/.test(letter)) { keyMap.set(questionId, letter); sourceMap.set(questionId, source); }
    }
    return NextResponse.json({ attempt, items: items.map((item) => ({ position: item.position, question_id: item.question_id, questions: questionMap.get(item.question_id) ?? null, answer: answerMap.get(item.question_id) ?? { selected_letter: null, is_correct: null }, correct_letter: keyMap.get(item.question_id) ?? null, key_source: sourceMap.get(item.question_id) ?? null, official_letter: sourceMap.get(item.question_id) === "oficial" ? keyMap.get(item.question_id) ?? null : null })) });
  } catch {
    return apiError("Não foi possível montar o resultado interno.", 500, "result_data_failed");
  }
}

