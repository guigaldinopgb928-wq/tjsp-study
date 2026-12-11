import { NextRequest, NextResponse } from "next/server";
import { apiError, getAuthorizedAdmin, parsePositiveInt } from "@/lib/server/study-api";
import { loadPublicQuestions } from "@/lib/server/internal-questions";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const access = await getAuthorizedAdmin();
  if (access.response) return access.response;
  const query = request.nextUrl.searchParams;
  const limit = parsePositiveInt(query.get("limit"), 20, 50);
  const offset = Math.min(1000000, Math.max(0, Math.floor(Number(query.get("offset") ?? 0) || 0)));
  try {
    const result = await loadPublicQuestions(access.db, { examId: query.get("exam_id") ?? undefined, topicId: query.get("topic_id") ?? undefined, difficulty: query.get("difficulty") ?? undefined, search: query.get("search")?.slice(0, 200) || undefined, limit, offset, includeAll: query.get("catalog") === "all", listingCache: true });
    return NextResponse.json({ questions: result.questions, pagination: { limit, offset, total: result.total } });
  } catch {
    return apiError("Não foi possível consultar o banco interno de questões.", 500, "questions_query_failed");
  }
}

