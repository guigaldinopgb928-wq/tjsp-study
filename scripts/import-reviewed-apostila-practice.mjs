import './load-env.mjs';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { databaseConfig } from '../lib/database-config.mjs';
import { buildCandidateIndex, importCandidateIndex } from './index-apostila-exercises.mjs';

const method = 'apostila_text_review_v1';
const hash = (value) => createHash('sha256').update(value).digest('hex');
const stableId = (value) => {
  const h = hash(value);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const sections = {
  'direito-processual-civil': { slug: 'direito_processual_civil', name: 'Direito Processual Civil', page: 190, heading: 'DIREITO\nPROCESSUAL\nCIVIL', block: 2 },
  'direito-pessoas-deficiencia': { slug: 'direito_pessoas_deficiencia', name: 'Direito das Pessoas com Deficiência', page: 340, heading: 'DIREITO DAS PESSOAS \nCOM DEFICIÊNCIA', block: 3 },
};

function summarize(result, reviewed) {
  const candidates = result.documents.flatMap((entry) => entry.candidates);
  const pending = candidates.filter((c) => c.reviewed_extraction?.status !== 'ready');
  return {
    method, source_document_id: reviewed.source_document_id,
    source_sha256: reviewed.source_sha256, source_year: null,
    inventory_scope: result.scope,
    inventory_candidates: candidates.length,
    published_questions: reviewed.summary.ready_count,
    pending_candidates: pending.length,
    reviewed_subset: reviewed.summary,
    pending_reason_counts: Object.fromEntries([...new Set(pending.flatMap((c) => c.reviewed_extraction?.reasons.length ? c.reviewed_extraction.reasons : c.reasons))].map((reason) => [reason, pending.filter((c) => (c.reviewed_extraction?.reasons.length ? c.reviewed_extraction.reasons : c.reasons).includes(reason)).length])),
    answer_key: { is_official: false, checked_twice: false, validation_scope: 'structural-extraction-and-publisher-answer-match' },
    documents: result.documents.map(({ document_id, page_count, summary }) => ({ document_id, page_count, ...summary })),
  };
}

export async function importReviewedPractice(db, { result, documents, reviewed }) {
  const source = documents.find((document) => document.id === reviewed.source_document_id);
  const [assets] = await db.query('SELECT sd.source_type,sa.sha256,sa.page_count FROM source_documents sd JOIN source_assets sa ON sa.document_id=sd.id WHERE sd.id=?', [source.id]);
  if (assets.length !== 1 || assets[0].source_type !== 'apostila' || assets[0].sha256 !== source.sha256 || Number(assets[0].page_count) !== source.page_count) throw new Error('Imported apostila source identity mismatch');
  const [pages] = await db.query('SELECT id,page_number,text_sha256,body_text FROM source_pages WHERE document_id=?', [source.id]);
  for (const page of source.pages) {
    const saved = pages.find((p) => p.id === page.id);
    if (!saved || saved.page_number !== page.page_number || saved.text_sha256 !== page.text_sha256 || hash(saved.body_text) !== page.text_sha256) throw new Error('Database apostila source page integrity mismatch');
  }
  await db.beginTransaction();
  try {
    await importCandidateIndex(db, result, documents);
    const managedIds = new Set(reviewed.questions.map((q) => q.id));
    for (const [sectionKey, section] of Object.entries(sections)) {
      const sectionQuestions = reviewed.questions.filter((q) => q.section === sectionKey && q.status === 'ready');
      const headingPage = source.pages[section.page - 1];
      if (!headingPage.body_text.includes(section.heading)) throw new Error('Original apostila section heading missing');
      const disciplineId = stableId(`official-section-discipline:${section.slug}`);
      await db.query('INSERT IGNORE INTO disciplines (id,slug,name,exam_block,display_order) VALUES (?,?,?,?,?)', [disciplineId, section.slug, section.name, section.block, 100]);
      const [disciplines] = await db.query('SELECT id FROM disciplines WHERE slug=?', [section.slug]);
      if (disciplines.length !== 1) throw new Error('Discipline identity mismatch');
      const examId = stableId(`apostila-practice:${source.sha256}:${sectionKey}`);
      const code = `APOSTILA-${sectionKey}`;
      const [existingBooks] = await db.query('SELECT id,source_document_id FROM exam_books WHERE id=? OR exam_code=?', [examId, code]);
      if (existingBooks.some((b) => b.id !== examId || b.source_document_id !== source.id)) throw new Error('Refusing to overwrite an unrelated exercise collection');
      await db.query(`INSERT INTO exam_books (id,year,exam_code,exam_name,booklet_version,question_count,source_document_id,answer_document_id,ingestion_status,answer_match_status)
        VALUES (?,NULL,?,?,NULL,?,?,?,'treino_validado','gabarito_editorial_conferido') ON DUPLICATE KEY UPDATE year=NULL,exam_name=VALUES(exam_name),question_count=VALUES(question_count),source_document_id=VALUES(source_document_id),answer_document_id=VALUES(answer_document_id),ingestion_status=VALUES(ingestion_status),answer_match_status=VALUES(answer_match_status)`,
      [examId, code, `Apostila — ${section.name}`, sectionQuestions.length, source.id, source.id]);
      const [existingQuestions] = await db.query('SELECT id FROM questions WHERE exam_id=?', [examId]);
      if (existingQuestions.some((q) => !managedIds.has(q.id))) throw new Error('Unmanaged question found in exercise collection');
      // A later stricter extraction may withdraw an item without deleting its study history.
      await db.query("UPDATE questions SET ingestion_status='pendente' WHERE exam_id=?", [examId]);
      for (const question of sectionQuestions) {
        const number = (question.block_index - 1) * 10 + question.local_number;
        const [existing] = await db.query('SELECT id,exam_id,question_number FROM questions WHERE id=? OR (exam_id=? AND question_number=?)', [question.id, examId, number]);
        if (existing.some((q) => q.id !== question.id || q.exam_id !== examId || q.question_number !== number)) throw new Error('Question identity collision');
        const [displayPages] = await db.query('SELECT question_id FROM question_source_pages WHERE question_id=?', [question.id]);
        if (displayPages.length) throw new Error('Editorial question must not display full source pages containing answers');
        await db.query(`INSERT INTO questions (id,exam_id,question_number,topic_id,passage_id,stem,source_page_number,source_column,image_required,ingestion_status)
          VALUES (?,?,?,NULL,NULL,?,?,'apostila_texto',0,'revisado') ON DUPLICATE KEY UPDATE stem=VALUES(stem),source_page_number=VALUES(source_page_number),source_column=VALUES(source_column),image_required=0,ingestion_status='revisado',passage_id=NULL`, [question.id, examId, number, question.stem, question.question_page]);
        const [extraOptions] = await db.query("SELECT id FROM question_options WHERE question_id=? AND option_letter NOT IN ('A','B','C','D','E')", [question.id]);
        if (extraOptions.length) throw new Error('Unexpected extra alternatives on editorial question');
        for (const letter of 'ABCDE') await db.query('INSERT INTO question_options (id,question_id,option_letter,option_text) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE option_text=VALUES(option_text)', [stableId(`option:${question.id}:${letter}`), question.id, letter, question.options[letter]]);
        await db.query(`INSERT INTO answer_keys (question_id,correct_letter,source_document_id,is_official,checked_twice,checked_at) VALUES (?,?,?,0,0,CURRENT_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE correct_letter=VALUES(correct_letter),source_document_id=VALUES(source_document_id),is_official=0,checked_twice=0,checked_at=CURRENT_TIMESTAMP(3)`, [question.id, question.correct_letter, source.id]);
        const [checks] = await db.query('SELECT method FROM apostila_question_checks WHERE question_id=?', [question.id]);
        if (checks.some((check) => check.method !== method)) throw new Error('Refusing to replace a different review method');
        await db.query(`INSERT INTO apostila_question_checks (question_id,source_document_id,source_sha256,method,evidence_json) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE source_document_id=VALUES(source_document_id),source_sha256=VALUES(source_sha256),method=VALUES(method),evidence_json=VALUES(evidence_json)`, [question.id, source.id, source.sha256, method, JSON.stringify({ ...question, extraction_version: reviewed.version, source_text_sha256: reviewed.source_text_sha256, offset_convention: reviewed.offset_convention })]);
        const classification = { method: 'cabecalho_apostila_pdf_v1', level: 'secao_apostila', heading_excerpt: section.heading, heading_page: section.page, question_page: question.question_page, source_document_id: source.id, source_sha256: source.sha256 };
        await db.query(`INSERT INTO question_section_classifications (question_id,discipline_id,source_document_id,heading_page_id,source_sha256,heading_text_sha256,evidence_json,method) VALUES (?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE discipline_id=VALUES(discipline_id),source_document_id=VALUES(source_document_id),heading_page_id=VALUES(heading_page_id),source_sha256=VALUES(source_sha256),heading_text_sha256=VALUES(heading_text_sha256),evidence_json=VALUES(evidence_json),method=VALUES(method)`, [question.id, disciplines[0].id, source.id, headingPage.id, source.sha256, headingPage.text_sha256, JSON.stringify(classification), classification.method]);
      }
    }
    for (const candidate of result.documents.flatMap((entry) => entry.candidates)) {
      const published = candidate.reviewed_extraction?.status === 'ready';
      await db.query('UPDATE staging_question_candidates SET requires_validation=?,validation_status=? WHERE id=?', [published ? 0 : 1, published ? 'publicado' : 'pendente', candidate.id]);
    }
    const [counts] = await db.query(`SELECT COUNT(*) AS questions,SUM(ak.is_official=0 AND ak.checked_twice=0) AS editorial_keys,SUM(e.year IS NULL) AS undated_questions FROM questions q JOIN exam_books e ON e.id=q.exam_id JOIN answer_keys ak ON ak.question_id=q.id JOIN apostila_question_checks ac ON ac.question_id=q.id WHERE e.source_document_id=? AND q.ingestion_status='revisado' AND ac.method=?`, [source.id, method]);
    for (const key of ['questions', 'editorial_keys', 'undated_questions']) if (Number(counts[0][key]) !== reviewed.summary.ready_count) throw new Error(`Post-import count mismatch: ${key}`);
    await db.commit();
    return summarize(result, reviewed);
  } catch (error) { await db.rollback(); throw error; }
}

async function main() {
  const input = await buildCandidateIndex();
  const config = databaseConfig();
  const requested = process.argv.find((arg) => arg.startsWith('--database='))?.slice('--database='.length);
  if (requested) {
    if (!['localhost', '127.0.0.1', '[::1]'].includes(config.host) || !['tjspstudy', 'tjspstudy_e2e'].includes(requested)) throw new Error('Database override is restricted to the two local study databases');
    config.database = requested;
  }
  const report = summarize(input.result, input.reviewed);
  if (process.argv.includes('--dry-run')) return console.log(JSON.stringify({ ...report, dry_run: true }));
  const db = await mysql.createConnection(config);
  try {
    await importReviewedPractice(db, input);
    await mkdir(join(process.cwd(), 'data/reports'), { recursive: true });
    await writeFile(join(process.cwd(), 'data/private/materials/apostila-exercises-index.json'), JSON.stringify(input.result, null, 2) + '\n');
    await writeFile(join(process.cwd(), `data/reports/apostila-import-${config.database}.json`), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ ...report, database: config.database, imported: true }));
  } finally { await db.end(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
