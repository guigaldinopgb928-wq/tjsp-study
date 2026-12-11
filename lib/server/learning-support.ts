import { randomUUID } from "node:crypto";
import type { Pool, RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";
import { AiError } from "@/lib/server/ai-provider";

export class LearningError extends Error {
  constructor(public readonly code: string, message: string, public readonly status: number) { super(message); }
}

export function learningError(error: unknown) {
  if (error instanceof LearningError || error instanceof AiError) return NextResponse.json({ error: { code: error.code, message: error.message } }, { status: error.status });
  return NextResponse.json({ error: { code: "learning_unavailable", message: "Não foi possível acessar seus dados de estudo. Verifique o banco e as migrações." } }, { status: 503 });
}

export function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value === "string") { try { return JSON.parse(value) as T; } catch { return fallback; } }
  return (value ?? fallback) as T;
}

// O bloqueio da linha do usuário também serializa requisições concorrentes.
export async function reserveAiUsage(db: Pool, userId: string, feature: string) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query("SELECT id FROM profiles WHERE id = ? FOR UPDATE", [userId]);
    const [rows] = await connection.query<RowDataPacket[]>("SELECT COUNT(*) AS total FROM ai_usage_events WHERE user_id = ? AND feature <> 'question_feedback' AND created_at > DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 HOUR)", [userId]);
    if (Number(rows[0].total) >= 30) throw new LearningError("ai_hourly_limit", "Limite de 30 gerações por hora atingido. Tente novamente mais tarde.", 429);
    await connection.query("INSERT INTO ai_usage_events (id, user_id, feature, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3))", [randomUUID(), userId, feature]);
    await connection.commit();
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}
