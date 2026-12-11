import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { apiError, getAuthorizedAdmin, seededShuffle } from "@/lib/server/study-api";
import { AttemptError } from "@/lib/server/attempt-service";
import { loadPublicQuestions, officialExamSql } from "@/lib/server/internal-questions";
import { EXAM_BLUEPRINT, loadExamClassifications, selectExamQuestions, type SelectedExamQuestion } from "@/lib/server/exam-blueprint";

export const dynamic = "force-dynamic";
const inputSchema = z.object({ mode: z.enum(["historical", "mixed", "practice", "review"]), exam_id: z.string().uuid().optional(), question_id: z.string().uuid().optional(), total: z.number().int().min(1).max(100).default(10), time_limit_seconds: z.number().int().min(0).max(21600).default(0), random_seed: z.string().min(1).max(100).optional(), requested_distribution: z.record(z.string().uuid(), z.number().int().min(0).max(100)).optional() });
const dbMode = { historical: "prova_original", mixed: "simulado_2026", practice: "lista", review: "revisao" } as const;

export async function POST(request: NextRequest) {
  const access = await getAuthorizedAdmin();
  if (access.response) return access.response;
  let input: z.infer<typeof inputSchema>;
  try { input = inputSchema.parse(await request.json()); } catch { return apiError("Parâmetros de tentativa inválidos.", 422, "invalid_attempt_input"); }
  if (input.mode === "historical" && !input.exam_id) return apiError("Prova histórica exige exam_id.", 422, "exam_required");
  if (input.question_id && (input.mode !== "practice" || input.total !== 1)) return apiError("Uma questão específica exige mode practice e total 1.", 422, "invalid_question_practice");
  const distribution = Object.entries(input.requested_distribution ?? {});
  if (input.mode === "mixed" && (input.total !== EXAM_BLUEPRINT.total || input.exam_id || distribution.length)) return apiError("O simulado utiliza 70 questões do acervo e a distribuição do edital 02/2026. Use treino para quantidades ou filtros personalizados.", 422, "invalid_mixed_blueprint");
  if (distribution.length && (input.mode === "historical" || distribution.reduce((sum, [, count]) => sum + count, 0) !== input.total)) return apiError("A distribuição por tópico deve somar o total de questões e só é aceita em treinos ou simulados.", 422, "invalid_distribution");
  try {
    const result = await withTransaction(async (connection) => {
      const available = await loadPublicQuestions(connection, { examId: input.exam_id, questionId: input.question_id, officialOnly: input.mode === "historical" || input.mode === "mixed", reviewUserId: input.mode === "review" ? access.userId : undefined, limit: 100000, offset: 0 });
      const uniqueQuestions = [...new Map(available.questions.map(question => [question.id, question])).values()];
      const seed = input.random_seed ?? randomUUID();
      if (input.mode === "historical") {
        const [exams] = await connection.query<RowDataPacket[]>(`SELECT e.question_count FROM exam_books e WHERE e.id = ? AND ${officialExamSql}`, [input.exam_id]);
        if (!exams[0]) throw new AttemptError("Prova não encontrada.", 404, "exam_not_found");
        if (Number(exams[0].question_count) !== uniqueQuestions.length) throw new AttemptError("Esta prova ainda possui questões sem validação completa. Use questões elegíveis no treino misto.", 409, "exam_incomplete");
        if (input.total !== Number(exams[0].question_count)) throw new AttemptError("Uma prova histórica deve conter todas as questões do caderno.", 422, "historical_question_count");
      }
      const ordered = input.mode === "historical" ? uniqueQuestions : seededShuffle(uniqueQuestions, seed);
      const selected: SelectedExamQuestion[] = input.mode === "mixed" ? selectExamQuestions(uniqueQuestions, await loadExamClassifications(connection), seed) : distribution.length ? distribution.flatMap(([topic, count]) => {
        const questions = ordered.filter((question) => question.topic_id === topic).slice(0, count);
        if (questions.length !== count) throw new AttemptError(`Questões elegíveis insuficientes para o tópico ${topic}.`, 409, "insufficient_topic_questions");
        return questions;
      }) : ordered.slice(0, input.total);
      if (selected.length < input.total) throw new AttemptError(`Apenas ${selected.length} questões elegíveis estão disponíveis; não é possível criar ${input.total}.`, 409, "insufficient_eligible_questions");
      const startedAt = new Date();
      const timeLimit = input.mode === "mixed" ? EXAM_BLUEPRINT.timeLimitSeconds : input.time_limit_seconds;
      const deadline = timeLimit > 0 ? new Date(startedAt.getTime() + timeLimit * 1000) : null;
      const id = randomUUID();
      await connection.query(`INSERT INTO attempts (id, user_id, exam_id, mode, status, started_at, deadline_at, time_limit_seconds, random_seed, requested_distribution, question_count) VALUES (?, ?, ?, ?, 'em_andamento', ?, ?, ?, ?, ?, ?)`, [id, access.userId, input.exam_id ?? null, dbMode[input.mode], startedAt, deadline, timeLimit, seed, JSON.stringify(input.mode === "mixed" ? { blueprint: EXAM_BLUEPRINT.version, quotas: EXAM_BLUEPRINT.quotas.map(({ key, count }) => ({ key, count })) } : input.requested_distribution ?? {}), selected.length]);
      const items = selected.map((question, position) => [randomUUID(), id, question.id, position, question.discipline_id ?? null, question.discipline_name ?? null]);
      await connection.query("INSERT INTO attempt_items (id, attempt_id, question_id, position, discipline_id, discipline_name) VALUES ?", [items]);
      return { attempt: { id, mode: dbMode[input.mode], status: "em_andamento", started_at: startedAt, deadline_at: deadline, time_limit_seconds: timeLimit, question_count: selected.length }, first_question: selected[0], progress: { current: 0, total: selected.length } };
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof AttemptError) return apiError(error.message, error.status, error.code);
    return apiError("Não foi possível criar a tentativa no banco interno.", 500, "attempt_insert_failed");
  }
}


export async function GET(request: NextRequest) {
  const access = await getAuthorizedAdmin();
  if (access.response) return access.response;
  const status = request.nextUrl.searchParams.get("status");
  if (status && !["em_andamento", "corrigido", "cancelado"].includes(status)) return apiError("Filtro de status inválido.", 422, "invalid_status");
  try {
    const [rows] = await access.db.query<RowDataPacket[]>(`SELECT a.id, a.exam_id, a.mode, a.status, a.started_at, a.submitted_at, a.deadline_at, a.question_count, a.correct_count, a.wrong_count, a.blank_count, a.score_numeric, (SELECT COUNT(*) FROM attempt_answers aa WHERE aa.attempt_id = a.id AND aa.selected_letter IS NOT NULL) AS answered_count FROM attempts a WHERE a.user_id = ? ${status ? "AND a.status = ?" : ""} ORDER BY a.started_at DESC LIMIT 100`, status ? [access.userId, status] : [access.userId]);
    return NextResponse.json({ attempts: rows.map((attempt) => ({ ...attempt, answered_count: Number(attempt.answered_count), remaining_seconds: attempt.deadline_at ? Math.max(0, Math.floor((new Date(attempt.deadline_at).getTime() - Date.now()) / 1000)) : null })) });
  } catch { return apiError("Não foi possível consultar as tentativas salvas.", 500, "attempts_query_failed"); }
}
