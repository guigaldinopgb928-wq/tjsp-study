import { randomUUID } from "node:crypto";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { eligibleQuestionSql, validAnswerKeySql } from "./internal-questions";

export class AttemptError extends Error {
  constructor(message: string, public status: number, public code: string) { super(message); }
}

type Attempt = RowDataPacket & {
  id: string; mode: string; status: string; started_at: Date | string; deadline_at: Date | string | null;
  time_limit_seconds: number | null; question_count: number; correct_count: number | null;
  wrong_count: number | null; blank_count: number | null; score_numeric: number | null;
  submitted_at: Date | string | null; duration_seconds: number | null;
};

// Autosave and correction acquire the SAME row lock before accessing answers.
// Submission is atomic; late saves cannot erase a committed correction.
async function lockAttempt(db: PoolConnection, userId: string, id: string) {
  const [rows] = await db.query<Attempt[]>(`SELECT id, mode, status, started_at, deadline_at, time_limit_seconds, question_count, correct_count, wrong_count, blank_count, score_numeric, submitted_at, duration_seconds FROM attempts WHERE id = ? AND user_id = ? FOR UPDATE`, [id, userId]);
  if (!rows[0]) throw new AttemptError("Tentativa não encontrada.", 404, "attempt_not_found");
  return rows[0];
}

export async function saveAnswer(db: PoolConnection, userId: string, id: string, questionId: string, selected: string | null, seconds?: number, now?: Date) {
  const attempt = await lockAttempt(db, userId, id);
  const checkedAt = now ?? new Date();
  if (attempt.status !== "em_andamento") throw new AttemptError("A tentativa já foi finalizada ou cancelada.", 409, "attempt_not_editable");
  if (attempt.deadline_at && new Date(attempt.deadline_at).getTime() <= checkedAt.getTime()) throw new AttemptError("O prazo da tentativa expirou. Finalize para consultar o resultado.", 409, "attempt_expired");
  const [items] = await db.query<RowDataPacket[]>("SELECT id FROM attempt_items WHERE attempt_id = ? AND question_id = ?", [id, questionId]);
  if (!items[0]) throw new AttemptError("A questão não pertence a esta tentativa.", 409, "question_not_in_attempt");
  const [confirmed] = await db.query<RowDataPacket[]>("SELECT confirmed_at FROM attempt_answers WHERE attempt_id = ? AND question_id = ?", [id, questionId]);
  if (confirmed[0]?.confirmed_at) throw new AttemptError("Esta resposta já foi corrigida. Refaça a questão em uma nova tentativa.", 409, "answer_already_confirmed");
  if (selected !== null) {
    const [options] = await db.query<RowDataPacket[]>("SELECT id FROM question_options WHERE question_id = ? AND option_letter = ?", [questionId, selected]);
    if (!options[0]) throw new AttemptError("A alternativa não pertence a esta questão.", 422, "invalid_option");
  }
  await db.query(`INSERT INTO attempt_answers (id, attempt_id, question_id, selected_letter, response_seconds, is_correct) VALUES (?, ?, ?, ?, ?, NULL) ON DUPLICATE KEY UPDATE selected_letter = VALUES(selected_letter), response_seconds = COALESCE(VALUES(response_seconds), response_seconds), is_correct = NULL`, [randomUUID(), id, questionId, selected, seconds ?? null]);
  return { question_id: questionId, selected_letter: selected, response_seconds: seconds ?? null };
}

async function recordError(db: PoolConnection, userId: string, questionId: string, topicId: string | null, now: Date) {
  await db.query(`INSERT INTO error_queue (id, user_id, question_id, topic_id, next_review_at, times_wrong, status) VALUES (?, ?, ?, ?, ?, 1, 'pendente') ON DUPLICATE KEY UPDATE times_wrong = times_wrong + 1, consecutive_correct = 0, interval_days = 1, last_reviewed_at = NULL, next_review_at = VALUES(next_review_at), status = 'pendente'`, [randomUUID(), userId, questionId, topicId, now]);
}

export async function confirmAnswer(db: PoolConnection, userId: string, id: string, questionId: string, selected: string, seconds?: number, now = new Date()) {
  await lockAttempt(db, userId, id);
  const [existing] = await db.query<RowDataPacket[]>("SELECT selected_letter, confirmed_at, feedback_correct_letter, feedback_key_official, is_correct FROM attempt_answers WHERE attempt_id = ? AND question_id = ?", [id, questionId]);
  const previous = existing[0];
  if (previous?.confirmed_at) {
    if (previous.selected_letter !== selected) throw new AttemptError("Esta resposta já foi corrigida e não pode ser trocada.", 409, "answer_already_confirmed");
    return { questionId, selectedLetter: selected, correctLetter: String(previous.feedback_correct_letter), isCorrect: Boolean(previous.is_correct), keySource: Number(previous.feedback_key_official) === 1 ? "oficial" : "editorial", confirmedAt: previous.confirmed_at, idempotent: true };
  }
  await saveAnswer(db, userId, id, questionId, selected, seconds, now);
  const [keys] = await db.query<RowDataPacket[]>(`SELECT ak.correct_letter, ak.is_official, q.topic_id FROM answer_keys ak JOIN questions q ON q.id = ak.question_id JOIN exam_books e ON e.id = q.exam_id WHERE q.id = ? AND ${validAnswerKeySql} AND ${eligibleQuestionSql}`, [questionId]);
  const key = keys[0];
  if (!key) throw new AttemptError("Esta questão não tem um gabarito validado disponível.", 409, "official_key_incomplete");
  const isCorrect = selected === key.correct_letter;
  await db.query("UPDATE attempt_answers SET is_correct = ?, confirmed_at = ?, submitted_at = ?, feedback_correct_letter = ?, feedback_key_official = ? WHERE attempt_id = ? AND question_id = ?", [Number(isCorrect), now, now, key.correct_letter, key.is_official, id, questionId]);
  if (!isCorrect) await recordError(db, userId, questionId, key.topic_id, now);
  return { questionId, selectedLetter: selected, correctLetter: String(key.correct_letter), isCorrect, keySource: Number(key.is_official) === 1 ? "oficial" : "editorial", confirmedAt: now, idempotent: false };
}

type CorrectionItem = RowDataPacket & { question_id: string; topic_id: string | null; selected_letter: string | null; correct_letter: string | null; is_official: number | null; response_seconds: number | null; confirmed_at: Date | null; feedback_correct_letter: string | null };
type QueueRow = RowDataPacket & { id: string; consecutive_correct: number; interval_days: number };

export async function finalizeAttempt(db: PoolConnection, userId: string, id: string, now = new Date()) {
  const attempt = await lockAttempt(db, userId, id);
  if (attempt.status === "corrigido") return { attempt, idempotent: true };
  if (attempt.status !== "em_andamento") throw new AttemptError("Esta tentativa não pode ser finalizada.", 409, "attempt_not_editable");
  const [rows] = await db.query<CorrectionItem[]>(`SELECT ai.question_id, q.topic_id, aa.selected_letter, aa.response_seconds, aa.confirmed_at, aa.feedback_correct_letter FROM attempt_items ai INNER JOIN questions q ON q.id = ai.question_id INNER JOIN exam_books e ON e.id = q.exam_id LEFT JOIN attempt_answers aa ON aa.attempt_id = ai.attempt_id AND aa.question_id = ai.question_id WHERE ai.attempt_id = ? ORDER BY ai.question_id`, [id]);
  // Preserve every frozen item; an unavailable key must block correction, not hide a question.
  const ids = rows.map((row) => row.question_id);
  const placeholders = ids.map(() => "?").join(",");
  const [keys] = ids.length ? await db.query<RowDataPacket[]>(`SELECT ak.question_id, ak.correct_letter, ak.is_official FROM answer_keys ak INNER JOIN questions q ON q.id = ak.question_id INNER JOIN exam_books e ON e.id = q.exam_id WHERE ak.question_id IN (${placeholders}) AND ${validAnswerKeySql} AND ${eligibleQuestionSql}`, ids) : [[]];
  const keyMap = new Map(keys.map((key) => [key.question_id, key]));
  const items = rows.map((row) => ({ ...row, correct_letter: keyMap.get(row.question_id)?.correct_letter ?? null, is_official: keyMap.get(row.question_id)?.is_official ?? null }));
  if (!items.length || items.length !== Number(attempt.question_count)) throw new AttemptError("A tentativa não possui todas as questões congeladas.", 409, "attempt_without_items");
  if (items.some((item) => !item.correct_letter || !/^[A-E]$/.test(item.correct_letter))) throw new AttemptError("A tentativa não possui gabarito validado completo e não pode ser corrigida.", 409, "official_key_incomplete");
  if (items.some((item) => item.confirmed_at && item.feedback_correct_letter !== item.correct_letter)) throw new AttemptError("O gabarito mudou após uma resposta corrigida. Revise a fonte antes de finalizar.", 409, "answer_key_changed");

  let correct = 0, wrong = 0, blank = 0;
  const officialLetters: Record<string, string> = {};
  const editorialLetters: Record<string, string> = {};
  for (const item of items) {
    const selected = item.selected_letter ?? null;
    const isCorrect = selected === null ? null : selected === item.correct_letter;
    (Number(item.is_official) === 1 ? officialLetters : editorialLetters)[item.question_id] = item.correct_letter!;
    if (isCorrect === true) correct += 1; else if (isCorrect === false) wrong += 1; else blank += 1;
    await db.query(`INSERT INTO attempt_answers (id, attempt_id, question_id, selected_letter, is_correct, submitted_at) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE is_correct = VALUES(is_correct), submitted_at = VALUES(submitted_at)`, [randomUUID(), id, item.question_id, selected, isCorrect === null ? null : Number(isCorrect), now]);
    if (isCorrect !== true && !item.confirmed_at) await recordError(db, userId, item.question_id, item.topic_id, now);
    if (attempt.mode === "revisao") {
      const [queues] = await db.query<QueueRow[]>("SELECT id, consecutive_correct, interval_days FROM error_queue WHERE user_id = ? AND question_id = ? FOR UPDATE", [userId, item.question_id]);
      const queue = queues[0];
      if (queue) {
        const consecutive = isCorrect === true ? Number(queue.consecutive_correct) + 1 : 0;
        const interval = isCorrect === true ? [1, 3, 7, 14, 30, 60][Math.min(consecutive - 1, 5)] : 1;
        const nextReview = new Date(now.getTime() + interval * 86_400_000);
        await db.query(`UPDATE error_queue SET consecutive_correct = ?, interval_days = ?, times_right_in_review = times_right_in_review + ?, last_reviewed_at = ?, next_review_at = ?, status = ? WHERE id = ? AND user_id = ?`, [consecutive, interval, Number(isCorrect === true), now, nextReview, isCorrect === true ? "revisado" : "pendente", queue.id, userId]);
        await db.query(`INSERT INTO review_events (id, user_id, queue_id, question_id, is_correct, duration_seconds, reviewed_at, interval_days_after) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [randomUUID(), userId, queue.id, item.question_id, Number(isCorrect === true), item.response_seconds, now, interval]);
      }
    }
  }
  const effectiveEnd = attempt.deadline_at ? Math.min(now.getTime(), new Date(attempt.deadline_at).getTime()) : now.getTime();
  const duration = Math.max(0, Math.floor((effectiveEnd - new Date(attempt.started_at).getTime()) / 1000));
  const score = (correct / items.length) * 100;
  await db.query(`UPDATE attempts SET status = 'corrigido', submitted_at = ?, duration_seconds = ?, correct_count = ?, wrong_count = ?, blank_count = ?, score_numeric = ?, results = ? WHERE id = ? AND user_id = ?`, [now, duration, correct, wrong, blank, score, JSON.stringify({ official_letters: officialLetters, editorial_letters: editorialLetters }), id, userId]);
  await db.query(`INSERT INTO study_sessions (id, user_id, minutes_studied, started_at, completed_at, notes) VALUES (?, ?, ?, ?, ?, ?)`, [randomUUID(), userId, Math.round(duration / 60), attempt.started_at, now, `Tentativa ${id}`]);
  return { attempt: { id, status: "corrigido", submitted_at: now, duration_seconds: duration, question_count: items.length, correct_count: correct, wrong_count: wrong, blank_count: blank, score_numeric: score }, correction: { correct, wrong, blank }, idempotent: false };
}
