import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";

type Database = Pool | PoolConnection;
type ListingEntry = { expiresAt: number; value: Promise<unknown> };
const listingCaches = new WeakMap<Database, Map<string, ListingEntry>>();

// Short-lived catalog data only. Attempts and corrections always use fresh queries.
function listingRead<T>(db: Database, key: string, read: () => Promise<T>, cached = false): Promise<T> {
  if (!cached) return read();
  let entries = listingCaches.get(db);
  if (!entries) { entries = new Map(); listingCaches.set(db, entries); }
  const known = entries.get(key);
  if (known && known.expiresAt > Date.now()) return known.value as Promise<T>;
  if (entries.size >= 32) entries.delete(entries.keys().next().value!);
  const entry: ListingEntry = { expiresAt: Date.now() + 30_000, value: Promise.resolve() };
  entry.value = read().then(value => { entry.expiresAt = Date.now() + 30_000; return value; }, error => { if (entries!.get(key) === entry) entries!.delete(key); throw error; });
  entries.set(key, entry);
  return entry.value as Promise<T>;
}
export type QuestionRow = RowDataPacket & { id: string; exam_id: string; question_number: number; stem: string; topic_id: string | null; source_page_number: number | null; difficulty: string | null; ingestion_status: string; image_required: number; year: number | null; exam_code: string | null; exam_name: string; source_type: string | null; booklet_version: number | null };
type OptionRow = RowDataPacket & { question_id: string; option_letter: string; option_text: string };

export const officialExamSql = `EXISTS (SELECT 1 FROM source_documents official_source WHERE official_source.id = e.source_document_id AND official_source.source_type = 'prova')`;

// Editorial keys require structural checks tied to the source and exact published text.
// The aliases q, e and ak are shared by eligibility, correction and post-submit reads.
// SHA-256 preserves option text identity without TiDB's unsupported correlated BINARY pushdown.
export const validAnswerKeySql = `ak.correct_letter IN ('A','B','C','D','E') AND (
  (ak.is_official = 1 AND ${officialExamSql})
  OR (ak.is_official = 0 AND ak.checked_at IS NOT NULL
    AND q.ingestion_status = 'revisado' AND q.image_required = 0 AND q.passage_id IS NULL
    AND e.ingestion_status = 'treino_validado' AND e.answer_match_status = 'gabarito_editorial_conferido'
    AND ak.source_document_id = e.source_document_id AND e.answer_document_id = e.source_document_id
    AND NOT EXISTS (SELECT 1 FROM question_source_pages editorial_pages WHERE editorial_pages.question_id = q.id)
    AND EXISTS (SELECT 1 FROM apostila_question_checks ac
      INNER JOIN source_documents sd ON sd.id = ac.source_document_id AND sd.source_type = 'apostila'
      INNER JOIN source_assets sa ON sa.document_id = sd.id AND sa.sha256 = ac.source_sha256
      WHERE ac.question_id = q.id AND ac.source_document_id = e.source_document_id
        AND ac.method = 'apostila_text_review_v1' AND ac.checked_at IS NOT NULL
        AND BINARY JSON_UNQUOTE(JSON_EXTRACT(ac.evidence_json, '$.stem')) = BINARY q.stem
        AND BINARY JSON_UNQUOTE(JSON_EXTRACT(ac.evidence_json, '$.correct_letter')) = BINARY ak.correct_letter
        AND JSON_EXTRACT(ac.evidence_json, '$.question_page') = q.source_page_number
        AND EXISTS (SELECT 1 FROM source_pages sp WHERE sp.document_id = sd.id AND sp.page_number = q.source_page_number)
        AND EXISTS (SELECT 1 FROM source_pages sp WHERE sp.document_id = sd.id AND sp.page_number = JSON_EXTRACT(ac.evidence_json, '$.answer_page'))
        AND (SELECT COUNT(*) FROM question_options qo WHERE qo.question_id = q.id) = 5
        AND (SELECT COUNT(*) FROM question_options qo WHERE qo.question_id = q.id AND qo.option_letter IN ('A','B','C','D','E')
          AND SHA2(JSON_UNQUOTE(JSON_EXTRACT(ac.evidence_json, CONCAT('$.options.', qo.option_letter))), 256) = SHA2(qo.option_text, 256)) = 5
    ))
)`;

// A single eligibility contract is shared by catalogs, attempts and reviews.
// Answer letters and review evidence are never returned by public question loaders.
export const eligibleQuestionSql = `q.ingestion_status IN ('revisado', 'importado')
  AND (q.image_required = 0 OR (q.ingestion_status = 'revisado'
    AND EXISTS (SELECT 1 FROM question_source_pages qsp INNER JOIN source_pages sp ON sp.id = qsp.source_page_id WHERE qsp.question_id = q.id AND sp.rendered_path IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM question_source_pages qsp INNER JOIN source_pages sp ON sp.id = qsp.source_page_id WHERE qsp.question_id = q.id AND sp.rendered_path IS NULL)))
  AND CHAR_LENGTH(TRIM(q.stem)) > 0
  AND q.stem NOT LIKE 'Questão %. Leia o enunciado e as alternativas nas páginas originais abaixo.%'
  AND e.ingestion_status IN ('validado', 'importado', 'treino_validado')
  AND EXISTS (SELECT 1 FROM answer_keys ak WHERE ak.question_id = q.id AND ${validAnswerKeySql})
  AND (SELECT COUNT(*) FROM question_options qo WHERE qo.question_id = q.id AND qo.option_letter IN ('A','B','C','D','E') AND CHAR_LENGTH(TRIM(qo.option_text)) > 0) = 5
  AND (q.passage_id IS NULL OR EXISTS (SELECT 1 FROM passages p WHERE p.id = q.passage_id AND p.visual_required = 0 AND CHAR_LENGTH(TRIM(p.body)) > 0))`;

export type PublicQuestion = {
  id: string; exam_id: string; question_number: number; stem: string; topic_id: string | null;
  source_page_number: number | null; difficulty: string | null; ingestion_status: string; image_required: boolean;
  exam_books: { year: number | null; exam_code: string | null; exam_name: string; source_type: string | null; booklet_version: number | null };
  question_options: { option_letter: string; option_text: string }[];
  source_pages: { document_id: string; page_number: number; url: string }[];
  figures?: { url: string; caption: string }[];
};

type QuestionFilters = { examId?: string; topicId?: string; difficulty?: string; search?: string; limit: number; offset?: number; includeAll?: boolean; officialOnly?: boolean; reviewUserId?: string; questionId?: string; listingCache?: boolean };
export async function loadPublicQuestions(db: Database, filters: QuestionFilters) {
  return listingRead(db, `questions:${JSON.stringify(filters)}`, () => queryPublicQuestions(db, filters), filters.listingCache === true && !filters.reviewUserId);
}

async function queryPublicQuestions(db: Database, filters: QuestionFilters) {
  const conditions = filters.includeAll ? ["1 = 1"] : [eligibleQuestionSql];
  const params: unknown[] = [];
  if (filters.officialOnly) conditions.push(officialExamSql);
  if (filters.examId) { conditions.push("q.exam_id = ?"); params.push(filters.examId); }
  if (filters.topicId) { conditions.push("q.topic_id = ?"); params.push(filters.topicId); }
  if (filters.difficulty) { conditions.push("q.difficulty = ?"); params.push(filters.difficulty); }
  if (filters.questionId) { conditions.push("q.id = ?"); params.push(filters.questionId); }
  if (filters.search?.trim()) {
    const pattern = `%${filters.search.trim().slice(0, 200).replace(/[=%_]/g, value => `=${value}`)}%`;
    conditions.push("(q.stem LIKE ? ESCAPE '=' OR e.exam_name LIKE ? ESCAPE '=' OR CAST(q.question_number AS CHAR) = ?)");
    params.push(pattern, pattern, filters.search.trim());
  }
  if (filters.reviewUserId) { conditions.push("EXISTS (SELECT 1 FROM error_queue eq WHERE eq.question_id = q.id AND eq.user_id = ? AND eq.status <> 'arquivado')"); params.push(filters.reviewUserId); }
  const where = conditions.join(" AND ");
  const [rows] = await db.query<(QuestionRow & { total_count: number })[]>(`SELECT COUNT(*) OVER() AS total_count, q.id, q.exam_id, q.question_number, q.stem, q.topic_id, q.source_page_number, q.difficulty, q.ingestion_status, q.image_required, e.year, e.exam_code, e.exam_name, sd.source_type, e.booklet_version FROM questions q INNER JOIN exam_books e ON e.id = q.exam_id LEFT JOIN source_documents sd ON sd.id = e.source_document_id WHERE ${where} ORDER BY q.exam_id, q.question_number LIMIT ? OFFSET ?`, [...params, filters.limit, filters.offset ?? 0]);
  let total = Number(rows[0]?.total_count ?? 0);
  if (!rows.length && (filters.offset ?? 0) > 0) {
    const [counts] = await db.query<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM questions q INNER JOIN exam_books e ON e.id = q.exam_id WHERE ${where}`, params);
    total = Number(counts[0]?.total ?? 0);
  }
  return { questions: await attachOptions(db, rows), total };
}

export async function attachOptions(db: Database, rows: QuestionRow[]): Promise<PublicQuestion[]> {
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const placeholders = ids.map(() => "?").join(",");
  const figureIds = rows.filter(row => row.source_type === "prova").map(row => row.id);
  const [[optionRows], [passages], [pages], [transcriptions]] = await Promise.all([
    db.query<OptionRow[]>(`SELECT question_id, option_letter, option_text FROM question_options WHERE question_id IN (${placeholders}) ORDER BY option_letter`, ids),
    db.query<RowDataPacket[]>(`SELECT q.id AS question_id, p.body FROM questions q INNER JOIN passages p ON p.id = q.passage_id INNER JOIN exam_books e ON e.id = q.exam_id WHERE q.id IN (${placeholders}) AND ${officialExamSql}`, ids),
    db.query<RowDataPacket[]>(`SELECT qsp.question_id, sp.document_id, sp.page_number FROM question_source_pages qsp INNER JOIN source_pages sp ON sp.id = qsp.source_page_id INNER JOIN questions q ON q.id = qsp.question_id INNER JOIN exam_books e ON e.id = q.exam_id WHERE qsp.question_id IN (${placeholders}) AND ${officialExamSql} AND sp.rendered_path IS NOT NULL ORDER BY qsp.question_id, qsp.display_order, sp.page_number`, ids),
    figureIds.length ? db.query<RowDataPacket[]>(`SELECT t.question_id, t.evidence_json FROM question_transcriptions t JOIN questions q ON q.id=t.question_id JOIN exam_books e ON e.id=q.exam_id JOIN source_assets a ON a.document_id=e.source_document_id AND a.sha256=t.source_sha256 WHERE t.question_id IN (${figureIds.map(() => "?").join(",")})`, figureIds) : Promise.resolve([[]] as [RowDataPacket[]]),
  ]);
  const figureMap = new Map<string, NonNullable<PublicQuestion["figures"]>>();
  for (const transcription of transcriptions) {
    let evidence: unknown = transcription.evidence_json;
    if (typeof evidence === "string") { try { evidence = JSON.parse(evidence); } catch { continue; } }
    if (!evidence || typeof evidence !== "object" || !("figures" in evidence) || !Array.isArray(evidence.figures)) continue;
    const figures = evidence.figures.slice(0, 100).flatMap((figure: unknown, index: number) => {
      if (!figure || typeof figure !== "object" || !("sha256" in figure) || typeof figure.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(figure.sha256)) return [];
      if (!("private_path" in figure) || typeof figure.private_path !== "string" || !figure.private_path.startsWith("data/private/")) return [];
      const caption = "caption" in figure && typeof figure.caption === "string" ? figure.caption.slice(0, 500) : "Figura da questão";
      return [{ url: `/api/questions/${transcription.question_id}/figures/${index}`, caption }];
    });
    figureMap.set(transcription.question_id, figures);
  }
  const sourcePages = new Map<string, PublicQuestion["source_pages"]>();
  for (const page of pages) sourcePages.set(page.question_id, [...(sourcePages.get(page.question_id) ?? []), { document_id: page.document_id, page_number: Number(page.page_number), url: `/api/materials/${page.document_id}/pages/${page.page_number}` }]);
  const passageMap = new Map(passages.map((passage) => [passage.question_id, String(passage.body)]));
  const options = new Map<string, { option_letter: string; option_text: string }[]>();
  for (const option of optionRows) options.set(option.question_id, [...(options.get(option.question_id) ?? []), { option_letter: option.option_letter, option_text: option.option_text }]);
  return rows.map((row) => ({ id: row.id, exam_id: row.exam_id, question_number: row.question_number, stem: passageMap.has(row.id) ? `${passageMap.get(row.id)}\n\n${row.stem}` : row.stem, topic_id: row.topic_id, source_page_number: row.source_page_number, difficulty: row.difficulty, ingestion_status: row.ingestion_status, image_required: Boolean(row.image_required), exam_books: { year: row.year, exam_code: row.exam_code, exam_name: row.exam_name, source_type: row.source_type, booklet_version: row.booklet_version }, question_options: options.get(row.id) ?? [], source_pages: row.source_type === 'apostila' ? [] : sourcePages.get(row.id) ?? [], figures: figureMap.get(row.id) ?? [] }));
}

export type PublicExam = RowDataPacket & { id: string; year: number | null; booklet_version: number | null; question_count: number; reviewed_question_count: number; ingestion_status: string; answer_match_status: string; available: boolean };
export async function loadExamCatalog(db: Database, options: { cache?: boolean } = {}): Promise<PublicExam[]> {
  return listingRead(db, "exam-catalog", () => queryExamCatalog(db), options.cache);
}
async function queryExamCatalog(db: Database): Promise<PublicExam[]> {
  const [rows] = await db.query<PublicExam[]>(`SELECT e.id, e.year, e.exam_code, e.exam_name, e.booklet_version, e.question_count, e.ingestion_status, e.answer_match_status, (SELECT COUNT(*) FROM questions q WHERE q.exam_id = e.id AND ${eligibleQuestionSql}) AS reviewed_question_count FROM exam_books e WHERE ${officialExamSql} ORDER BY e.year DESC, e.exam_code, e.booklet_version LIMIT 1000`);
  return rows.map((exam) => ({ ...exam, question_count: Number(exam.question_count), reviewed_question_count: Number(exam.reviewed_question_count), available: Number(exam.question_count) > 0 && Number(exam.reviewed_question_count) === Number(exam.question_count) }));
}

export async function loadPracticeSources(db: Database, options: { cache?: boolean } = {}) {
  return listingRead(db, "practice-sources", () => queryPracticeSources(db), options.cache);
}
async function queryPracticeSources(db: Database) {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT e.id, e.year, e.exam_name, e.booklet_version, sd.source_type, COUNT(*) AS reviewed_question_count FROM questions q INNER JOIN exam_books e ON e.id = q.exam_id INNER JOIN source_documents sd ON sd.id = e.source_document_id WHERE ${eligibleQuestionSql} GROUP BY e.id, e.year, e.exam_name, e.booklet_version, sd.source_type ORDER BY sd.source_type = 'prova' DESC, e.year DESC, e.exam_name, e.booklet_version LIMIT 1000`);
  return rows.map((source) => ({ ...source, reviewed_question_count: Number(source.reviewed_question_count) }));
}

export async function loadAvailableQuestionCount(db: Database) {
  return listingRead(db, "question-count", async () => {
    const [rows] = await db.query<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM questions q JOIN exam_books e ON e.id=q.exam_id WHERE ${eligibleQuestionSql}`);
    return Number(rows[0]?.total ?? 0);
  }, true);
}
