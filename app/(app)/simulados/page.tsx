import Link from "next/link";
import type { RowDataPacket } from "mysql2";
import { ModulePage } from "@/components/module-page";
import { ExamCatalog } from "@/components/exam-catalog";
import { dbQuery, getDb, hasDatabaseConfig } from "@/lib/db";
import { loadExamCatalog, type PublicExam } from "@/lib/server/internal-questions";

export const dynamic = "force-dynamic";

type Counts = RowDataPacket & { exams_count: number; published_questions: number; staged_files: number; staged_candidates: number };
type Exam = PublicExam;

async function getCounts(): Promise<Counts | null> {
  if (!hasDatabaseConfig()) return null;
  try {
    const rows = await dbQuery<Counts[]>("SELECT (SELECT COUNT(*) FROM exam_books) AS exams_count, (SELECT COUNT(*) FROM questions WHERE ingestion_status IN ('revisado', 'importado')) AS published_questions, (SELECT COUNT(*) FROM staged_files) AS staged_files, (SELECT COUNT(*) FROM staging_question_candidates) AS staged_candidates");
    return rows[0] ?? null;
  } catch { return null; }
}

async function getExams(): Promise<Exam[]> {
  const db = getDb(); if (!db) return [];
  try { return await loadExamCatalog(db, { cache: true }); } catch { return []; }
}

export default async function SimuladosPage() {
  const [counts, exams] = await Promise.all([getCounts(), getExams()]);
  const published = Number(counts?.published_questions ?? 0);
  const staged = Number(counts?.staged_candidates ?? 0);
  return <main className="content"><ModulePage eyebrow="Treinar · simulados" title="Treine no formato certo." lead="As provas históricas foram conectadas ao banco interno. Questões com extração estrutural segura e gabarito correspondente ficam disponíveis; itens visuais ou incompletos permanecem bloqueados." statusTitle={published > 0 ? "Provas importadas; itens especiais bloqueados" : "Banco interno conectado; simulados aguardando publicação"} statusDescription={published > 0 ? `${published} questões estão disponíveis para treino. A prova de 2013 permanece consultável sem correção e itens com alerta visual não entram em tentativas.` : "O servidor próprio está conectado, mas nenhuma questão foi publicada como elegível."} /><ExamCatalog initialExams={exams} /><section className="status-card"><h2>Estado da migração</h2><p>{counts ? `${counts.exams_count} provas, ${counts.staged_files} arquivos e ${staged} candidatas estão no banco interno. As apostilas completas estão na biblioteca; os candidatos a exercícios precisam de revisão antes de entrar nos simulados.` : "O banco interno ainda não respondeu ao servidor."}</p><div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 16 }}><Link className="action-button" href="/teste-tecnico">Abrir teste técnico</Link><Link className="action-button secondary" href="/diagnostico">Abrir diagnóstico</Link></div></section></main>;
}

