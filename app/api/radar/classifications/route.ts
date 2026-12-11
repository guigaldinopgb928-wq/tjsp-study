import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { getAuthorizedAdmin, apiError } from "@/lib/server/study-api";
import { learningError } from "@/lib/server/learning-support";

const inputSchema = z.object({ questionId: z.string().uuid(), topicId: z.string().uuid(), reviewed: z.literal(true) }).strict();
export async function POST(request: NextRequest) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError("Informe a questão, o assunto e a confirmação de revisão.", 422);
  const connection = await access.db.getConnection();
  try {
    await connection.beginTransaction();
    const [questions] = await connection.query<RowDataPacket[]>("SELECT id FROM questions WHERE id = ? FOR UPDATE", [parsed.data.questionId]);
    const [topics] = await connection.query<RowDataPacket[]>("SELECT t.id FROM topics t JOIN disciplines d ON d.id = t.discipline_id WHERE t.id = ? AND d.active = 1", [parsed.data.topicId]);
    if (!questions.length || !topics.length) { await connection.rollback(); return apiError("Questão ou assunto não encontrado.", 404); }
    await connection.query("UPDATE questions SET topic_id = ? WHERE id = ?", [parsed.data.topicId, parsed.data.questionId]);
    await connection.query("INSERT INTO question_topic_reviews (question_id, topic_id, reviewed_by, method) VALUES (?, ?, ?, 'revisao_humana') ON DUPLICATE KEY UPDATE topic_id = VALUES(topic_id), reviewed_by = VALUES(reviewed_by), reviewed_at = UTC_TIMESTAMP(3), method = VALUES(method)", [parsed.data.questionId, parsed.data.topicId, access.userId]);
    await connection.commit();
    return NextResponse.json({ reviewed: true });
  } catch (error) { await connection.rollback(); return learningError(error); }
  finally { connection.release(); }
}
