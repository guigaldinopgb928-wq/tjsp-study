import { NextRequest } from "next/server";
import type { RowDataPacket } from "mysql2";
import { apiError, getAuthorizedAdmin } from "@/lib/server/study-api";
import { materialResponse } from "@/lib/server/private-material";

export const dynamic = "force-dynamic";
export async function GET(request: NextRequest, context: { params: Promise<{ documentId: string; page: string }> }) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  const { documentId, page } = await context.params;
  if (!/^\d{1,5}$/.test(page) || Number(page) < 1) return apiError("Página inválida.", 422);
  const [rows] = await access.db.query<RowDataPacket[]>("SELECT rendered_path FROM source_pages WHERE document_id = ? AND page_number = ?", [documentId, Number(page)]);
  if (!rows[0]?.rendered_path) return apiError("Página não encontrada.", 404);
  try { return await materialResponse(request, rows[0].rendered_path, "image/png"); }
  catch { return apiError("Página original indisponível.", 503, "source_unavailable"); }
}
