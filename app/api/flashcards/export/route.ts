import { NextRequest, NextResponse } from "next/server";
import { apiError, getAuthorizedAdmin } from "@/lib/server/study-api";
import { flashcardFilters, loadFlashcardExport } from "@/lib/server/flashcard-catalog";
import { exportFlashcards } from "@/lib/flashcard-export";

export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  const format = request.nextUrl.searchParams.get("format") ?? "csv";
  if (format !== "csv" && format !== "json" && format !== "anki") return apiError("Formato de download inválido.", 422);
  try {
    const cards = await loadFlashcardExport(access.db, access.userId, flashcardFilters(request.nextUrl.searchParams));
    const file = exportFlashcards(cards, format);
    const bytes = new TextEncoder().encode(file.body);
    let offset = 0;
    const stream = new ReadableStream<Uint8Array>({ pull(controller) { if (offset >= bytes.length) { controller.close(); return; } controller.enqueue(bytes.subarray(offset, offset + 65536)); offset += 65536; } });
    return new NextResponse(stream, { headers: { "Content-Type": file.mime, "Content-Disposition": `attachment; filename="TJSP-flashcards-${cards.length}.${file.extension}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Flashcard-Count": String(cards.length) } });
  } catch { return apiError("Não foi possível preparar o download. Tente novamente.", 503); }
}
