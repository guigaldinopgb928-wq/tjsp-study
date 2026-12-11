import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { dbQuery, hasDatabaseConfig } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!hasDatabaseConfig()) return NextResponse.json({ ok: false, service: "tjsp-study", database: "not_configured" }, { status: 503 });
  try {
    const rows = await dbQuery<RowDataPacket[]>("SELECT 1 AS ok");
    const [counts] = await Promise.all([
      dbQuery<RowDataPacket[]>("SELECT (SELECT COUNT(*) FROM staged_files) AS staged_files, (SELECT COUNT(*) FROM staging_question_candidates) AS candidates"),
    ]);
    return NextResponse.json({ ok: Number(rows[0]?.ok) === 1, service: "tjsp-study", database: "ready", staging: counts[0] ?? { staged_files: 0, candidates: 0 } });
  } catch {
    return NextResponse.json({ ok: false, service: "tjsp-study", database: "unavailable" }, { status: 503 });
  }
}
