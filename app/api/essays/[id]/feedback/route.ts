import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedAdmin, apiError } from "@/lib/server/study-api";
import { correctEssay, feedbackInput } from "@/lib/server/essays";
import { learningError } from "@/lib/server/learning-support";

export const dynamic = "force-dynamic";
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  const { id } = await context.params;
  const parsed = feedbackInput.safeParse(await request.json().catch(() => null));
  if (!z.string().uuid().safeParse(id).success || !parsed.success) return apiError("Selecione versão e rubrica válidas.", 422);
  try { return NextResponse.json(await correctEssay(access.db, access.userId, id, parsed.data)); }
  catch (error) { return learningError(error); }
}
