import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { questionClassificationsSql } from "./question-classifications";
import { seededShuffle } from "./study-api";
import { AttemptError } from "./attempt-service";
import type { PublicQuestion } from "./internal-questions";

// Edital TJSP 02/2026, DEJESP 4542, p. 138 and Anexo VIII, p. 154–156.
// Direito has a quota for the entire block; the edital does not assign quotas to its branches.
export const EXAM_BLUEPRINT = {
  version: "TJSP-02-2026-v1", total: 70, timeLimitSeconds: 18000,
  sourceUrl: "https://www.tjsp.jus.br/atc/dejesp/consultaSimples.do?cdCaderno=10&cdVolume=4542&nuDiario=4542&nuSeqpagina=138",
  quotas: [
    { key: "portugues", label: "Língua Portuguesa", count: 16, slugs: ["portugues"] },
    { key: "direito", label: "Conhecimentos em Direito", count: 30, slugs: ["direito_penal", "direito_processual_penal", "direito_processual_civil", "direito_constitucional", "direito_administrativo", "normas_corregedoria"] },
    { key: "atualidades", label: "Atualidades", count: 4, slugs: ["atualidades", "atualidades_pcd"] },
    { key: "matematica", label: "Matemática", count: 4, slugs: ["matematica"] },
    { key: "informatica", label: "Informática", count: 9, slugs: ["informatica"] },
    { key: "raciocinio_logico", label: "Raciocínio Lógico", count: 7, slugs: ["raciocinio_logico"] },
  ],
};

export type ExamClassification = { question_id: string; discipline_id: string; discipline: string; slug: string };
export type SelectedExamQuestion = PublicQuestion & { discipline_id?: string; discipline_name?: string };

export function selectExamQuestions(questions: PublicQuestion[], classifications: ExamClassification[], seed: string): SelectedExamQuestion[] {
  const classified = new Map(classifications.map((row) => [row.question_id, row]));
  const ordered = seededShuffle(questions, seed);
  return EXAM_BLUEPRINT.quotas.flatMap((quota) => {
    const pool = ordered.filter((question) => quota.slugs.includes(classified.get(question.id)?.slug ?? ""));
    if (pool.length < quota.count) throw new AttemptError(`Há ${pool.length} questões elegíveis classificadas em ${quota.label}; são necessárias ${quota.count}.`, 409, "insufficient_discipline_questions");
    // Random selection for the official block, then stable discipline grouping. Sorting is stable,
    // so questions remain shuffled inside each discipline. No invented per-branch quota.
    return pool.slice(0, quota.count).sort((a, b) => quota.slugs.indexOf(classified.get(a.id)!.slug) - quota.slugs.indexOf(classified.get(b.id)!.slug))
      .map((question) => ({ ...question, discipline_id: classified.get(question.id)!.discipline_id, discipline_name: classified.get(question.id)!.discipline }));
  });
}

export async function loadExamClassifications(db: PoolConnection) {
  const [rows] = await db.query<(RowDataPacket & ExamClassification)[]>(`SELECT c.question_id, c.discipline_id, c.discipline, d.slug FROM (${questionClassificationsSql}) c JOIN disciplines d ON d.id = c.discipline_id`);
  return rows;
}
