import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { apiError, getAuthorizedAdmin } from "@/lib/server/study-api";
import { nextFlashcardReview } from "@/lib/flashcard-schedule";
import { flashcardFilters, loadFlashcardPage } from "@/lib/server/flashcard-catalog";

export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  const params = request?.nextUrl.searchParams ?? new URLSearchParams();
  const page = Number(params.get("page") ?? 0);
  if (!Number.isInteger(page) || page < 0 || page > 100000) return apiError("Página inválida.", 422);
  try {
    return NextResponse.json(await loadFlashcardPage(access.db, access.userId, flashcardFilters(params), page));
  } catch { return apiError("Não foi possível carregar os flashcards. Tente novamente.", 503); }
}
const reviewInput = z.object({ id: z.string().uuid(), origin: z.enum(["catalog", "personal"]).default("catalog"), rating: z.enum(["again", "hard", "good", "easy"]), repetitions: z.number().int().min(0).max(1000000) }).strict();
export async function POST(request: NextRequest) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  const parsed = reviewInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError("Revisão inválida.", 422);
  let connection;
  try {
    connection = await access.db.getConnection();
    await connection.beginTransaction();
    if (parsed.data.origin === "personal") {
      const [cards] = await connection.query<RowDataPacket[]>("SELECT id,interval_days,repetitions FROM personal_flashcards WHERE id=? AND user_id=? FOR UPDATE", [parsed.data.id, access.userId]);
      if (!cards.length) { await connection.rollback(); return apiError("Flashcard não encontrado.", 404); }
      const card = cards[0];
      if (Number(card.repetitions) !== parsed.data.repetitions) { await connection.rollback(); return apiError("Este cartão já foi revisado em outra sessão. Atualize a lista.", 409); }
      const schedule = nextFlashcardReview(parsed.data.rating, Number(card.interval_days), Number(card.repetitions));
      await connection.query("UPDATE personal_flashcards SET interval_days=?,next_review_at=?,repetitions=? WHERE id=? AND user_id=?", [schedule.intervalDays, schedule.nextReviewAt, schedule.repetitions, card.id, access.userId]);
      await connection.query("INSERT INTO personal_flashcard_reviews (id,user_id,flashcard_id,grade,reviewed_at) VALUES (?,?,?,?,UTC_TIMESTAMP(3))", [randomUUID(), access.userId, card.id, schedule.grade]);
      await connection.commit();
      return NextResponse.json({ review: { ...schedule, id: parsed.data.id } });
    }
    const [catalog] = await connection.query<RowDataPacket[]>("SELECT id,front_md,back_md FROM flashcard_catalog WHERE id=? AND active=1", [parsed.data.id]);
    if (!catalog.length) { await connection.rollback(); return apiError("Flashcard não encontrado.", 404); }
    await connection.query(`INSERT INTO flashcards (id,user_id,catalog_id,front_md,back_md,interval_days) VALUES (?,?,?,?,?,0) ON DUPLICATE KEY UPDATE catalog_id=VALUES(catalog_id)`, [randomUUID(), access.userId, parsed.data.id, catalog[0].front_md, catalog[0].back_md]);
    const [cards] = await connection.query<RowDataPacket[]>("SELECT id,interval_days,repetitions FROM flashcards WHERE user_id=? AND catalog_id=? FOR UPDATE", [access.userId, parsed.data.id]);
    const card = cards[0];
    if (Number(card.repetitions) !== parsed.data.repetitions) { await connection.rollback(); return apiError("Este cartão já foi revisado em outra sessão. Atualize a lista.", 409); }
    const schedule = nextFlashcardReview(parsed.data.rating, Number(card.interval_days), Number(card.repetitions));
    await connection.query("UPDATE flashcards SET interval_days=?,next_review_at=?,repetitions=? WHERE id=? AND user_id=?", [schedule.intervalDays, schedule.nextReviewAt, schedule.repetitions, card.id, access.userId]);
    await connection.query("INSERT INTO flashcard_reviews (id,user_id,flashcard_id,grade) VALUES (?,?,?,?)", [randomUUID(), access.userId, card.id, schedule.grade]);
    await connection.commit();
    return NextResponse.json({ review: { ...schedule, id: parsed.data.id } });
  } catch { await connection?.rollback(); return apiError("Não foi possível salvar a revisão. Tente novamente.", 503); }
  finally { connection?.release(); }
}
