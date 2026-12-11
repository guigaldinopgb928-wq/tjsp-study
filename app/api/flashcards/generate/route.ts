import { NextRequest, NextResponse } from "next/server";
import { apiError, getAuthorizedAdmin } from "@/lib/server/study-api";
import { learningError } from "@/lib/server/learning-support";
import { createPersonalFlashcards, personalFlashcardInput } from "@/lib/server/personal-flashcards";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function POST(request: NextRequest) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  const input = personalFlashcardInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return apiError("Escolha a matéria, informe um tema de 2 a 120 caracteres e uma quantidade de 3, 5 ou 8 cartões.", 422);
  try { return NextResponse.json(await createPersonalFlashcards(access.db, access.userId, input.data), { status: 201 }); }
  catch (error) { return learningError(error); }
}
