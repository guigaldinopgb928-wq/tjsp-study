import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { AttemptError, saveAnswer, confirmAnswer } from "@/lib/server/attempt-service";
import { apiError, getAuthorizedAdmin } from "@/lib/server/study-api";

export const dynamic = "force-dynamic";
const bodySchema = z.object({ selected_letter: z.enum(["A", "B", "C", "D", "E"]).nullable(), response_seconds: z.number().int().min(0).max(86400).optional() });

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string; questionId: string }> }) {
  const access = await getAuthorizedAdmin();
  if (access.response) return access.response;
  const { id, questionId } = await context.params;
  let body: z.infer<typeof bodySchema>;
  try { body = bodySchema.parse(await request.json()); } catch { return apiError("Resposta inválida; use A, B, C, D, E ou null.", 422, "invalid_answer"); }
  try {
    const answer = await withTransaction((db) => saveAnswer(db, access.userId, id, questionId, body.selected_letter, body.response_seconds));
    return NextResponse.json({ answer, state: "saved" });
  } catch (error) {
    if (error instanceof AttemptError) return apiError(error.message, error.status, error.code);
    return apiError("Não foi possível salvar a resposta no banco interno.", 500, "answer_save_failed");
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string; questionId: string }> }) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  const { id, questionId } = await context.params;
  const parsed = bodySchema.extend({ selected_letter: z.enum(["A", "B", "C", "D", "E"]) }).strict().safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError("Escolha uma alternativa para corrigir.", 422, "invalid_answer");
  try {
    const feedback = await withTransaction(db => confirmAnswer(db, access.userId, id, questionId, parsed.data.selected_letter, parsed.data.response_seconds));
    return NextResponse.json({ feedback });
  } catch (error) {
    if (error instanceof AttemptError) return apiError(error.message, error.status, error.code);
    return apiError("Não foi possível corrigir esta resposta. Tente novamente.", 500, "answer_confirmation_failed");
  }
}
