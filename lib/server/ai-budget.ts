import { randomUUID } from "node:crypto";
import type { Pool, RowDataPacket } from "mysql2/promise";
import { getDb } from "@/lib/db";

export class AiBudgetError extends Error {
  constructor(public code: string, message: string, public status = 429) { super(message); }
}
function limit(name: string, fallback: string) {
  const value = process.env[name]?.trim() ?? fallback;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(value)) throw new AiBudgetError("ai_budget_config", "A IA foi pausada: limite financeiro inválido.", 503);
  const amount = Math.round(Number(value) * 1_000_000);
  if (amount > 100_000_000) throw new AiBudgetError("ai_budget_config", "A IA foi pausada: limite financeiro fora da faixa segura.", 503);
  return amount;
}
export function aiBudgetLimits() {
  return { monthly: null, daily: limit("AI_DAILY_BUDGET_USD", "1"), enabled: process.env.AI_ENABLED !== "false" };
}
export function budgetModel(model: string) {
  if (!["gpt-4.1-mini", "gpt-4.1-mini-2025-04-14"].includes(model)) throw new AiBudgetError("ai_model_budget_unknown", "A IA foi pausada: o preço deste modelo precisa de conferência.", 503);
  return "gpt-4.1-mini-2025-04-14";
}
// Prices: https://developers.openai.com/api/docs/models/gpt-4.1-mini (2026-11-20).
// Reserve at 2x standard $0.40/$1.60 per million tokens, no cache discount.
// UTF-8 bytes bound text tokens; overhead and image patch allowance are additional.
// Reservations are NEVER refunded, including errors/timeouts: this is a conservative
// spending allowance, not the provider's invoice. Each repair is a separate reservation.
export function estimateAiReservation(input: { model: string; instructions: string; input: string; schema: Record<string, unknown>; maxTokens: number; imageCount: number }) {
  budgetModel(input.model);
  if (!Number.isInteger(input.maxTokens) || input.maxTokens < 1 || input.maxTokens > 8000 || !Number.isInteger(input.imageCount) || input.imageCount < 0 || input.imageCount > 4) throw new AiBudgetError("ai_request_budget_invalid", "A solicitação excedeu o limite seguro da IA.", 422);
  const bytes = Buffer.byteLength(input.instructions + input.input + JSON.stringify(input.schema), "utf8");
  if (bytes > 350_000) throw new AiBudgetError("ai_request_budget_invalid", "O conteúdo excedeu o limite seguro da IA.", 422);
  const tokens = bytes + 8192 + input.imageCount * 4096;
  return Math.ceil((tokens * 8 + input.maxTokens * 32) / 10);
}
async function periods(db: Pick<Pool,"query">) {
  const [rows] = await db.query<RowDataPacket[]>("SELECT DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m') AS month_key,DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m-%d') AS day_key");
  return [String(rows[0].month_key), String(rows[0].day_key)];
}
export async function reserveAiBudget(amount: number, feature: string, model: string, database?: Pool) {
  const limits = aiBudgetLimits(); budgetModel(model);
  if (!limits.enabled) throw new AiBudgetError("ai_disabled", "A IA está pausada para controle de gastos.");
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new AiBudgetError("ai_budget_config", "Não foi possível calcular o limite da IA.", 503);
  const db = database ?? getDb();
  if (!db) throw new AiBudgetError("ai_budget_unavailable", "A IA foi pausada porque o controle de gastos está indisponível.", 503);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const keys = await periods(connection as unknown as Pool);
    for (const key of keys) await connection.query("INSERT IGNORE INTO ai_budget_periods(period_key) VALUES (?)", [key]);
    const [rows] = await connection.query<RowDataPacket[]>("SELECT period_key,reserved_microusd FROM ai_budget_periods WHERE period_key IN (?,?) ORDER BY period_key FOR UPDATE", keys);
    for (let index=0;index<keys.length;index++) {
      const used = Number(rows.find(row=>row.period_key===keys[index])?.reserved_microusd);
      if (!Number.isSafeInteger(used)) throw new AiBudgetError("ai_budget_unavailable", "Controle de gastos indisponível.", 503);
      if (index===1 && used + amount > limits.daily) throw new AiBudgetError("ai_budget_exhausted", "O limite diário de créditos da IA foi atingido. Tente no próximo dia (UTC).");
    }
    await connection.query("UPDATE ai_budget_periods SET reserved_microusd=reserved_microusd+?,request_count=request_count+1 WHERE period_key IN (?,?)", [amount,...keys]);
    await connection.query("INSERT INTO ai_budget_reservations(id,feature,model,reserved_microusd) VALUES (?,?,?,?)", [randomUUID(),feature.slice(0,100),model,amount]);
    await connection.commit();
  } catch(error) { await connection.rollback(); if(error instanceof AiBudgetError) throw error; throw new AiBudgetError("ai_budget_unavailable", "A IA foi pausada porque o controle de gastos está indisponível.", 503); }
  finally { connection.release(); }
}
export async function aiBudgetStatus() {
  const limits=aiBudgetLimits(),db=getDb();
  if(!db) throw new AiBudgetError("ai_budget_unavailable","Controle de gastos indisponível.",503);
  const keys=await periods(db);
  const [rows]=await db.query<RowDataPacket[]>("SELECT period_key,reserved_microusd,request_count FROM ai_budget_periods WHERE period_key IN (?,?)",keys);
  return {enabled:limits.enabled,currency:"USD",accounting:"conservative_reservations",timezone:"UTC",monthly:{period:keys[0],limitUsd:null,reservedUsd:Number(rows.find(r=>r.period_key===keys[0])?.reserved_microusd??0)/1e6},daily:{period:keys[1],limitUsd:limits.daily/1e6,reservedUsd:Number(rows.find(r=>r.period_key===keys[1])?.reserved_microusd??0)/1e6}};
}
