import type { RowDataPacket } from "mysql2";
import { getPrivateAccess } from "@/lib/auth";
import { dbQuery, getDb, hasDatabaseConfig } from "@/lib/db";
import { loadAvailableQuestionCount } from "@/lib/server/internal-questions";
import { questionClassificationsSql } from "@/lib/server/question-classifications";

export type DashboardSnapshot = {
  status: "ready" | "not_configured" | "schema_pending";
  questionsResolved: number; correctAnswers: number; accuracyPercent: number | null;
  studyMinutes: number; weeklySeconds: number; generatedAt: number; questionsValidated: number; questionsImported: number;
  reviewsDue: number; activeDays: number; weeklyMinutes: number;
  correctedAttempts: number; correctedQuestions: number; blankAnswers: number;
  disciplines: { id: string; name: string; responses: number; correct: number; accuracyPercent: number }[];
  recentAttempts: { id: string; name: string; submittedAt: string; total: number; correct: number; wrong: number; blank: number }[];
  weeklySessions: { date: string; sessions: number; minutes: number; seconds: number }[];
};
const emptySnapshot: DashboardSnapshot = { status: "schema_pending", questionsResolved: 0, correctAnswers: 0, accuracyPercent: null, studyMinutes: 0, weeklySeconds: 0, generatedAt: 0, questionsValidated: 0, questionsImported: 0, reviewsDue: 0, activeDays: 0, weeklyMinutes: 0, correctedAttempts: 0, correctedQuestions: 0, blankAnswers: 0, disciplines: [], recentAttempts: [], weeklySessions: [] };
type MetricsRow = RowDataPacket & { questions_validated: number; questions_imported: number; reviews_due: number; questions_resolved: number; correct_answers: number; corrected_attempts: number; corrected_questions: number; blank_answers: number };

export async function getDashboardSnapshot(): Promise<DashboardSnapshot> {
  if (!hasDatabaseConfig()) return { ...emptySnapshot, status: "not_configured" };
  const access = await getPrivateAccess();
  if (access.status !== "authenticated") return { ...emptySnapshot, status: "not_configured" };
  try {
    const db = getDb();
    if (!db) return { ...emptySnapshot };
    const weekStart = startOfWeek();
    const [rows, disciplineRows, attemptRows, sessionRows, questionsValidated] = await Promise.all([dbQuery<MetricsRow[]>(`SELECT
      (SELECT COUNT(*) FROM questions) AS questions_imported,
      (SELECT COUNT(*) FROM error_queue WHERE user_id = ? AND next_review_at <= UTC_TIMESTAMP(3) AND status <> 'arquivado') AS reviews_due,
      (SELECT COUNT(*) FROM attempt_answers aa INNER JOIN attempts a ON a.id = aa.attempt_id WHERE a.user_id = ? AND (a.status = 'corrigido' OR aa.confirmed_at IS NOT NULL) AND aa.selected_letter IS NOT NULL AND aa.is_correct IS NOT NULL) AS questions_resolved,
      (SELECT COUNT(*) FROM attempt_answers aa INNER JOIN attempts a ON a.id = aa.attempt_id WHERE a.user_id = ? AND (a.status = 'corrigido' OR aa.confirmed_at IS NOT NULL) AND aa.selected_letter IS NOT NULL AND aa.is_correct = 1) AS correct_answers,
      (SELECT COUNT(*) FROM attempts WHERE user_id = ? AND status = 'corrigido') AS corrected_attempts,
      (SELECT COALESCE(SUM(question_count), 0) FROM attempts WHERE user_id = ? AND status = 'corrigido') AS corrected_questions,
      (SELECT COALESCE(SUM(blank_count), 0) FROM attempts WHERE user_id = ? AND status = 'corrigido') AS blank_answers`, [access.user.id, access.user.id, access.user.id, access.user.id, access.user.id, access.user.id]),
      dbQuery<RowDataPacket[]>(`SELECT c.discipline_id AS id, c.discipline AS name, COUNT(*) AS responses, SUM(aa.is_correct = 1) AS correct
        FROM attempt_answers aa JOIN attempts a ON a.id = aa.attempt_id
        JOIN questions q ON q.id = aa.question_id
        JOIN (${questionClassificationsSql}) c ON c.question_id = q.id
        WHERE a.user_id = ? AND (a.status = 'corrigido' OR aa.confirmed_at IS NOT NULL) AND aa.selected_letter IS NOT NULL AND aa.is_correct IS NOT NULL
        GROUP BY c.discipline_id, c.discipline ORDER BY c.discipline`, [access.user.id]),
      dbQuery<RowDataPacket[]>(`SELECT a.id, a.mode, a.submitted_at, a.question_count, a.correct_count, a.wrong_count, a.blank_count, e.exam_name, e.year
        FROM attempts a LEFT JOIN exam_books e ON e.id = a.exam_id
        WHERE a.user_id = ? AND a.status = 'corrigido' ORDER BY a.submitted_at DESC, a.id DESC LIMIT 10`, [access.user.id]),
      dbQuery<RowDataPacket[]>(`SELECT DATE_FORMAT(CONVERT_TZ(t.recorded_at, '+00:00', '-03:00'), '%Y-%m-%d') AS study_date,
        COUNT(DISTINCT t.session_id) AS sessions, COALESCE(SUM(t.seconds), 0) AS seconds
        FROM study_activity_ticks t JOIN study_activity_sessions s ON s.id=t.session_id
        WHERE s.user_id = ? AND t.seconds > 0 AND t.recorded_at >= ? AND t.recorded_at <= UTC_TIMESTAMP(3)
        GROUP BY study_date ORDER BY study_date`, [access.user.id, weekStart]),
      loadAvailableQuestionCount(db),
    ]);
    const row = rows[0];
    if (!row) return { ...emptySnapshot };
    const questionsResolved = Number(row.questions_resolved ?? 0);
    const correctAnswers = Number(row.correct_answers ?? 0);
    const weeklySessions = sessionRows.map((session) => ({ date: String(session.study_date), sessions: Number(session.sessions), minutes: Math.floor(Number(session.seconds)/60), seconds: Number(session.seconds) }));
    const weeklySeconds = weeklySessions.reduce((total, session) => total + session.seconds, 0);
    const minutes = Math.floor(weeklySeconds/60);
    return { status: "ready", generatedAt:Date.now(), questionsResolved, correctAnswers, accuracyPercent: questionsResolved > 0 ? Math.round((correctAnswers / questionsResolved) * 100) : null, studyMinutes: minutes, weeklySeconds, questionsValidated, questionsImported: Number(row.questions_imported ?? 0), reviewsDue: Number(row.reviews_due ?? 0), activeDays: weeklySessions.length, weeklyMinutes: minutes,
      correctedAttempts: Number(row.corrected_attempts), correctedQuestions: Number(row.corrected_questions), blankAnswers: Number(row.blank_answers), weeklySessions,
      disciplines: disciplineRows.map((discipline) => ({ id: String(discipline.id), name: String(discipline.name), responses: Number(discipline.responses), correct: Number(discipline.correct), accuracyPercent: Math.round(Number(discipline.correct) / Number(discipline.responses) * 100) })),
      recentAttempts: attemptRows.map((attempt) => ({ id: String(attempt.id), name: attempt.exam_name ? `${attempt.exam_name}${attempt.year ? ` · ${attempt.year}` : ""}` : attempt.mode === "revisao" ? "Revisão de erros" : attempt.mode === "lista" ? "Treino de questões" : "Simulado misto", submittedAt: new Date(attempt.submitted_at).toISOString(), total: Number(attempt.question_count), correct: Number(attempt.correct_count), wrong: Number(attempt.wrong_count), blank: Number(attempt.blank_count) })),
    };
  } catch { return { ...emptySnapshot }; }
}

export function startOfWeek(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: string) => Number(parts.find((value) => value.type === type)?.value);
  const date = new Date(Date.UTC(part("year"), part("month") - 1, part("day"), 3));
  const day = date.getUTCDay();
  date.setUTCDate(date.getUTCDate() + (day === 0 ? -6 : 1 - day));
  return date.toISOString().slice(0, 19).replace("T", " ");
}
