import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { getAuthorizedAdmin } from "@/lib/server/study-api";
export const dynamic = "force-dynamic";
export async function GET() {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  const [rows] = await access.db.query<RowDataPacket[]>("SELECT d.id, d.title, d.source_type, d.source_year, d.source_filename, a.page_count FROM source_documents d INNER JOIN source_assets a ON a.document_id = d.id ORDER BY d.source_type, d.source_year, d.title");
  return NextResponse.json({ materials: rows.map(row => ({ ...row, url: `/api/materials/${row.id}` })) });
}
