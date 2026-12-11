import { NextRequest, NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { AttemptError, finalizeAttempt } from "@/lib/server/attempt-service";
import { apiError, getAuthorizedAdmin } from "@/lib/server/study-api";

export const dynamic = "force-dynamic";

export async function POST(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const access = await getAuthorizedAdmin();
  if (access.response) return access.response;
  const { id } = await context.params;
  try {
    const result = await withTransaction((db) => finalizeAttempt(db, access.userId, id));
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AttemptError) return apiError(error.message, error.status, error.code);
    return apiError("Falha ao finalizar a tentativa no banco interno.", 500, "attempt_finalize_failed");
  }
}
