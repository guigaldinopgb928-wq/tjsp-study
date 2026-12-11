import { NextRequest } from "next/server";
import downloads from "@/data/curation/flashcard-downloads.json";
import { apiError, getAuthorizedAdmin } from "@/lib/server/study-api";
import { materialResponse } from "@/lib/server/private-material";

export const dynamic = "force-dynamic";
export async function GET(request: NextRequest, context: { params: Promise<{ fileId: string }> }) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  const { fileId } = await context.params;
  const file = downloads.find(item => item.id === fileId);
  if (!file) return apiError("Arquivo não encontrado.", 404);
  try {
    const response = await materialResponse(request, file.path, file.mime, file.sha256);
    const disposition = file.kind === "pdf" && request.nextUrl?.searchParams.get("download") !== "1" ? "inline" : "attachment";
    response.headers.set("Content-Disposition", `${disposition}; filename="${file.filename}"`);
    return response;
  } catch { return apiError("O arquivo não está disponível neste momento.", 503); }
}
