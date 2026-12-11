import { NextRequest } from "next/server";
import type { RowDataPacket } from "mysql2";
import { apiError, getAuthorizedAdmin } from "@/lib/server/study-api";
import { materialResponse } from "@/lib/server/private-material";

export const dynamic = "force-dynamic";
export async function GET(request: NextRequest, context: { params: Promise<{ documentId: string }> }) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  const { documentId } = await context.params;
  const [rows] = await access.db.query<RowDataPacket[]>("SELECT a.private_path, a.sha256, d.source_filename FROM source_assets a JOIN source_documents d ON d.id=a.document_id WHERE a.document_id = ?", [documentId]);
  if (!rows[0]) return apiError("Material não encontrado.", 404);
  try {
    const response = await materialResponse(request, rows[0].private_path, "application/pdf", rows[0].sha256);
    if (request.nextUrl.searchParams.get("download") === "1") {
      const filename = String(rows[0].source_filename || "material.pdf").replace(/[\r\n"\\/]/g, "_");
      response.headers.set("Content-Disposition", `attachment; filename="material.pdf"; filename*=UTF-8''${encodeURIComponent(filename).replace(/'/g, "%27")}`);
    }
    return response;
  }
  catch { return apiError("Arquivo original indisponível ou com integridade divergente.", 503, "source_unavailable"); }
}
