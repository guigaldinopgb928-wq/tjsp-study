import type { Pool, RowDataPacket } from "mysql2/promise";
import { attachOptions, validAnswerKeySql, type QuestionRow } from "@/lib/server/internal-questions";
import { LearningError } from "@/lib/server/learning-support";

export async function tutorErrorContext(db: Pool, userId: string, errorId?: string, threadId?: string) {
  let resolvedId = errorId;
  if (threadId) {
    const [threads] = await db.query<RowDataPacket[]>("SELECT error_queue_id FROM tutor_threads WHERE id = ? AND user_id = ?", [threadId, userId]);
    if (!threads.length) throw new LearningError("thread_not_found", "Conversa não encontrada.", 404);
    if (errorId && threads[0].error_queue_id !== errorId) throw new LearningError("thread_context_mismatch", "Abra uma nova conversa para esta questão.", 422);
    resolvedId = threads[0].error_queue_id ?? undefined;
  }
  if (!resolvedId) return null;
  const [rows] = await db.query<(QuestionRow & RowDataPacket)[]>(`SELECT q.*, e.year, e.exam_code, e.exam_name, e.booklet_version, e.source_document_id, sd.source_type, ak.correct_letter, ak.is_official,
    (SELECT aa.selected_letter FROM attempt_answers aa JOIN attempts a ON a.id = aa.attempt_id WHERE aa.question_id=q.id AND a.user_id=eq.user_id AND (a.status='corrigido' OR aa.confirmed_at IS NOT NULL) AND (aa.is_correct=0 OR aa.selected_letter IS NULL) ORDER BY aa.submitted_at DESC LIMIT 1) AS selected_letter
    FROM error_queue eq JOIN questions q ON q.id=eq.question_id JOIN exam_books e ON e.id=q.exam_id
    JOIN source_documents sd ON sd.id=e.source_document_id JOIN answer_keys ak ON ak.question_id=q.id
    WHERE ${validAnswerKeySql} AND eq.id=? AND eq.user_id=? AND EXISTS (SELECT 1 FROM attempt_items ai JOIN attempts a ON a.id=ai.attempt_id LEFT JOIN attempt_answers checked ON checked.attempt_id=a.id AND checked.question_id=ai.question_id WHERE ai.question_id=q.id AND a.user_id=eq.user_id AND (a.status='corrigido' OR checked.confirmed_at IS NOT NULL))`, [resolvedId, userId]);
  if (!rows.length) throw new LearningError("error_not_found", "Questão corrigida não encontrada no seu caderno.", 404);
  const [question] = await attachOptions(db, rows);
  const row = rows[0];
  return { errorId: resolvedId, questionId: row.id, number: row.question_number, exam: row.exam_name,
    stem: question.stem, options: question.question_options, selectedLetter: row.selected_letter,
    correctLetter: row.correct_letter, answerSource: Number(row.is_official) === 1 ? "gabarito oficial recebido" : "gabarito editorial conferido",
    imageRequired: question.image_required, sourceDocumentId: row.source_document_id, sourcePage: row.source_page_number };
}
