import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { withTransaction } from "@/lib/db";
import { apiError, getAuthorizedAdmin } from "@/lib/server/study-api";
import { AttemptError } from "@/lib/server/attempt-service";
import { loadPublicQuestions } from "@/lib/server/internal-questions";

export const dynamic = "force-dynamic";
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const access = await getAuthorizedAdmin();
  if (access.response) return access.response;
  const { id } = await context.params;
  try {
    const attemptId = await withTransaction(async (connection) => {
      const [rows] = await connection.query<RowDataPacket[]>("SELECT question_id FROM error_queue WHERE id = ? AND user_id = ? AND status <> 'arquivado' FOR UPDATE", [id, access.userId]);
      const error = rows[0];
      if (!error) throw new AttemptError("Erro não encontrado no caderno.", 404, "error_not_found");
      const eligible = await loadPublicQuestions(connection, { questionId: error.question_id, limit: 1 });
      if (!eligible.questions.length) throw new AttemptError("Esta questão aguarda validação do conteúdo e do gabarito para revisão.", 409, "question_not_eligible");
      const [existing] = await connection.query<RowDataPacket[]>("SELECT a.id FROM attempts a INNER JOIN attempt_items ai ON ai.attempt_id = a.id WHERE a.user_id = ? AND a.mode = 'revisao' AND a.status = 'em_andamento' AND a.question_count = 1 AND ai.question_id = ? ORDER BY a.started_at DESC LIMIT 1", [access.userId, error.question_id]);
      if (existing[0]) return existing[0].id;
      const attempt = randomUUID();
      await connection.query("INSERT INTO attempts (id, user_id, mode, status, started_at, time_limit_seconds, random_seed, question_count) VALUES (?, ?, 'revisao', 'em_andamento', UTC_TIMESTAMP(3), 0, ?, 1)", [attempt, access.userId, `review-${error.question_id}`]);
      await connection.query("INSERT INTO attempt_items (id, attempt_id, question_id, position) VALUES (?, ?, ?, 0)", [randomUUID(), attempt, error.question_id]);
      return attempt;
    });
    return NextResponse.json({ attempt_id: attemptId });
  } catch (error) {
    if (error instanceof AttemptError) return apiError(error.message, error.status, error.code);
    return apiError("Não foi possível iniciar a revisão do erro.", 500, "error_review_failed");
  }
}
