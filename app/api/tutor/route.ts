import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { getAuthorizedAdmin, apiError } from "@/lib/server/study-api";
import { aiConfiguration } from "@/lib/server/ai-provider";
import { askTutor, tutorHistory, tutorInput } from "@/lib/server/tutor";
import { learningError } from "@/lib/server/learning-support";

export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  try {
    const threadId = request.nextUrl.searchParams.get("threadId");
    if (threadId) {
      if (!z.string().uuid().safeParse(threadId).success) return apiError("Conversa inválida.", 422);
      return NextResponse.json({ messages: await tutorHistory(access.db, access.userId, threadId), aiConfigured: aiConfiguration().configured });
    }
    const errorId = request.nextUrl.searchParams.get("errorId");
    if (errorId && !z.string().uuid().safeParse(errorId).success) return apiError("Questão inválida.", 422);
    const [threads] = await access.db.query<RowDataPacket[]>(`SELECT id, title, updated_at FROM tutor_threads WHERE user_id = ? ${errorId ? "AND error_queue_id = ?" : ""} ORDER BY updated_at DESC LIMIT 50`, errorId ? [access.userId, errorId] : [access.userId]);
    return NextResponse.json({ threads, aiConfigured: aiConfiguration().configured });
  } catch (error) { return learningError(error); }
}
export async function POST(request: NextRequest) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  const parsed = tutorInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError("Informe uma pergunta entre 3 e 3.000 caracteres.", 422, "invalid_tutor_input");
  try { return NextResponse.json(await askTutor(access.db, access.userId, parsed.data), { status: 201 }); }
  catch (error) { return learningError(error); }
}
