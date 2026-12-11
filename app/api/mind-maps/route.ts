import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { apiError, getAuthorizedAdmin } from "@/lib/server/study-api";
import { generateStructured } from "@/lib/server/ai-provider";
import { learningError, parseJson, reserveAiUsage } from "@/lib/server/learning-support";
import { retrieveSources } from "@/lib/server/study-retrieval";
import { mindMapGeneration, mindMapInput } from "@/lib/server/mind-maps";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  try {
    const id = request.nextUrl.searchParams.get("id");
    if (id) {
      if (!z.string().uuid().safeParse(id).success) return apiError("Mapa inválido.", 422);
      const [rows] = await access.db.query<RowDataPacket[]>("SELECT id, title, nodes, edges, mermaid_source, verified, source_text, citations_json FROM mind_maps WHERE id = ? AND user_id = ?", [id, access.userId]);
      if (!rows.length) return apiError("Mapa não encontrado.", 404);
      const row = rows[0];
      return NextResponse.json({ map: { id: row.id, title: row.title, nodes: parseJson(row.nodes, []), edges: parseJson(row.edges, []), caveat: row.mermaid_source, verified: Boolean(row.verified), content: row.source_text ?? "", citations: parseJson(row.citations_json, []) } });
    }
    const [rows] = await access.db.query<RowDataPacket[]>("SELECT id, title, verified, created_at FROM mind_maps WHERE user_id = ? ORDER BY created_at DESC LIMIT 50", [access.userId]);
    return NextResponse.json({ maps: rows });
  } catch (error) { return learningError(error); }
}

export async function POST(request: NextRequest) {
  const access = await getAuthorizedAdmin(); if (access.response) return access.response;
  const parsed = mindMapInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError("Informe um assunto de 2 a 255 caracteres. Se colar um trecho, use entre 10 e 24.000 caracteres.", 422, "invalid_mind_map_input");
  try {
    const sources = await retrieveSources(access.db, `${parsed.data.title}\n${parsed.data.content}`);
    if (!sources.length && !parsed.data.content) return apiError("Não encontrei trechos desse assunto no acervo. Especifique o tema ou cole um trecho para organizar.", 422, "insufficient_map_sources");
    await reserveAiUsage(access.db, access.userId, "mind_map");
    const generated = await generateStructured(mindMapGeneration(parsed.data, sources));
    const citedIds = new Set(generated.result.nodes.flatMap((node) => node.source_ids));
    const citations = sources.filter((source) => citedIds.has(source.id));
    const id = randomUUID();
    await access.db.query("INSERT INTO mind_maps (id, user_id, title, nodes, edges, mermaid_source, source_text, citations_json, model_id, verified) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)", [id, access.userId, parsed.data.title, JSON.stringify(generated.result.nodes), JSON.stringify(generated.result.edges), generated.result.caveat, parsed.data.content || null, JSON.stringify(citations), generated.model]);
    return NextResponse.json({ map: { id, title: parsed.data.title, content: parsed.data.content, ...generated.result, citations, verified: false } }, { status: 201 });
  } catch (error) { return learningError(error); }
}
