import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedAdmin, apiError } from "@/lib/server/study-api";
import { loadEssay, saveVersion, versionInput } from "@/lib/server/essays";
import { learningError } from "@/lib/server/learning-support";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export async function GET(_request: NextRequest, context: Context) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return apiError("Redação inválida.", 422);
  try { return NextResponse.json(await loadEssay(access.db, access.userId, id)); }
  catch (error) { return learningError(error); }
}
export async function POST(request: NextRequest, context: Context) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  const { id } = await context.params;
  const parsed = versionInput.safeParse(await request.json().catch(() => null));
  if (!z.string().uuid().safeParse(id).success || !parsed.success) return apiError("Texto ou versão da redação inválidos.", 422);
  try { return NextResponse.json(await saveVersion(access.db, access.userId, id, parsed.data), { status: 201 }); }
  catch (error) { return learningError(error); }
}
