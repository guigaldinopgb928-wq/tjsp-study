import "./load-env.mjs";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import { databaseConfig } from "../lib/database-config.mjs";
import { privatePath, validateDocument } from "./material-validation.mjs";

export const method = "cabecalho_original_pdf_v1";
const disciplines = {
  portugues: ["Língua Portuguesa", 1],
  atualidades: ["Atualidades", 3],
  atualidades_pcd: ["Atualidades e Noções sobre Direitos das Pessoas com Deficiência", 3],
  matematica: ["Matemática", 3],
  informatica: ["Informática", 3],
  raciocinio_logico: ["Raciocínio Lógico", 3],
  direito_penal: ["Direito Penal", 2],
  direito_processual_penal: ["Direito Processual Penal", 2],
  direito_processual_civil: ["Direito Processual Civil", 2],
  direito_constitucional: ["Direito Constitucional", 2],
  direito_administrativo: ["Direito Administrativo", 2],
  normas_corregedoria: ["Normas da Corregedoria Geral da Justiça", 2],
};

// Each tuple is [first question, PDF page, exact official section]. Ranges end at the next section.
export const sections = {
  TJSP1206: [[1, 3, "portugues"], [31, 7, "atualidades"], [35, 8, "matematica"], [39, 9, "informatica"], [43, 10, "direito_penal"], [49, 11, "direito_processual_penal"], [55, 12, "direito_processual_civil"], [61, 13, "direito_constitucional"], [68, 14, "direito_administrativo"], [75, 15, "normas_corregedoria"]],
  TJSP1402: [[1, 3, "portugues"], [25, 8, "atualidades"], [29, 9, "matematica"], [39, 14, "informatica"], [55, 18, "raciocinio_logico"], [65, 21, "direito_penal"], [71, 22, "direito_processual_penal"], [77, 23, "direito_processual_civil"], [84, 24, "direito_constitucional"], [90, 26, "direito_administrativo"], [97, 28, "normas_corregedoria"]],
  TJSP1503: [[1, 3, "portugues"], [25, 8, "direito_penal"], [31, 9, "direito_processual_penal"], [37, 10, "direito_processual_civil"], [44, 12, "direito_constitucional"], [50, 13, "direito_administrativo"], [57, 15, "normas_corregedoria"], [61, 16, "atualidades"], [65, 17, "matematica"], [75, 21, "informatica"], [91, 24, "raciocinio_logico"]],
  TJSP1701: [[1, 2, "portugues"], [25, 6, "direito_penal"], [31, 7, "direito_processual_penal"], [38, 8, "direito_processual_civil"], [45, 10, "direito_constitucional"], [52, 11, "direito_administrativo"], [60, 13, "normas_corregedoria"], [65, 14, "atualidades_pcd"], [71, 16, "matematica"], [77, 19, "informatica"], [91, 21, "raciocinio_logico"]],
  TJSP1704: [[1, 3, "portugues"], [25, 8, "direito_penal"], [31, 9, "direito_processual_penal"], [38, 11, "direito_processual_civil"], [45, 12, "direito_constitucional"], [52, 13, "direito_administrativo"], [60, 15, "normas_corregedoria"], [65, 17, "atualidades"], [71, 18, "matematica"], [77, 21, "informatica"], [91, 24, "raciocinio_logico"]],
  TJSP2101: [[1, 3, "portugues"], [25, 7, "direito_penal"], [31, 8, "direito_processual_penal"], [38, 10, "direito_processual_civil"], [45, 12, "direito_constitucional"], [52, 13, "direito_administrativo"], [60, 15, "normas_corregedoria"], [65, 17, "atualidades"], [71, 18, "matematica"], [77, 21, "informatica"], [91, 23, "raciocinio_logico"]],
};
const normalize = (value) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/gi, "").toLowerCase();
const stableId = (value) => {
  const h = createHash("sha256").update(value).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

export function classifyExam(exam, document) {
  const ranges = sections[exam.code];
  if (!ranges || document.id !== exam.document_id || document.sha256 !== exam.source_sha256 || document.source_type !== "prova") throw new Error("Unrecognized exam source");
  if (exam.questions.length !== exam.count || new Set(exam.questions.map((q) => q.question_number)).size !== exam.count) throw new Error("Incomplete or duplicate question manifest");
  const result = [];
  for (const [index, [first, pageNumber, slug]] of ranges.entries()) {
    const last = (ranges[index + 1]?.[0] ?? exam.count + 1) - 1;
    const page = document.pages.find((p) => p.page_number === pageNumber);
    if (!page) throw new Error(`Missing heading page: ${exam.code}/${pageNumber}`);
    const lines = page.body_text.split("\n");
    const expected = normalize(disciplines[slug][0]);
    let heading;
    for (let i = 0; i < lines.length; i++) {
      for (const width of [1, 2]) {
        const excerpt = lines.slice(i, i + width).join("\n");
        const normalized = normalize(excerpt).replace(/^rascunho/, "");
        if (normalized !== expected) continue;
        const following = lines.slice(i + width).join("\n");
        const firstNumber = following.match(/^\s*(\d{1,3})\.\s/m)?.[1];
        if (Number(firstNumber) !== first) throw new Error(`Section first-question mismatch: ${exam.code}/${slug}`);
        heading = excerpt;
        break;
      }
      if (heading) break;
    }
    if (!heading) throw new Error(`Original section heading missing: ${exam.code}/${slug}`);
    for (let number = first; number <= last; number++) {
      const question = exam.questions.find((q) => q.question_number === number);
      if (!question || question.source_page_number < pageNumber || question.source_page_number > (ranges[index + 1]?.[1] ?? document.page_count)) throw new Error(`Question outside section pages: ${exam.code}/${number}`);
      if (number === first && question.source_page_number !== pageNumber) throw new Error("Heading/first question page mismatch");
      result.push({ number, slug, headingPage: page, evidence: {
        source_document_id: document.id, source_sha256: document.sha256, exam_code: exam.code,
        heading_page: pageNumber, heading_page_id: page.id, heading_excerpt: heading,
        heading_page_text_sha256: page.text_sha256, first_question: first, last_question: last,
        question_number: number, question_page: question.source_page_number, question_source_page_ids: question.source_page_ids,
        level: "secao_oficial", method,
      } });
    }
  }
  if (result.length !== exam.count) throw new Error("Classification does not cover the complete exam");
  return result;
}

async function main() {
  const materialRoot = join(process.cwd(), "data/private/materials");
  const manifest = JSON.parse(await readFile(join(materialRoot, "exams-validated.json"), "utf8"));
  if (manifest.version !== "original-pages-v1") throw new Error("Unsupported source manifest");
  const classified = [];
  for (const exam of manifest.exams) {
    if (!/^[a-f0-9]{64}$/.test(exam.source_sha256)) throw new Error("Invalid source digest");
    const document = JSON.parse(await readFile(join(materialRoot, `${exam.source_sha256}.json`), "utf8"));
    validateDocument(document, await readFile(privatePath(process.cwd(), document.private_path)));
    classified.push({ exam, document, rows: classifyExam(exam, document) });
  }
  const counts = {};
  for (const { rows } of classified) for (const row of rows) counts[row.slug] = (counts[row.slug] ?? 0) + 1;
  const summary = { exams: classified.length, questions: classified.reduce((n, e) => n + e.rows.length, 0), method, counts };
  if (process.argv.includes("--dry-run")) return console.log(JSON.stringify({ ...summary, dry_run: true }));
  const connection = await mysql.createConnection(databaseConfig());
  try {
    await connection.beginTransaction();
    const disciplineIds = new Map();
    for (const [slug, [name, block]] of Object.entries(disciplines)) {
      const id = stableId(`official-section-discipline:${slug}`);
      await connection.query("INSERT IGNORE INTO disciplines (id,slug,name,exam_block,display_order) VALUES (?,?,?,?,?)", [id, slug, name, block, Object.keys(disciplines).indexOf(slug)]);
      const [found] = await connection.query("SELECT id FROM disciplines WHERE slug=?", [slug]);
      if (found.length !== 1) throw new Error("Discipline identity mismatch");
      disciplineIds.set(slug, found[0].id);
    }
    for (const { exam, document, rows } of classified) {
      const [books] = await connection.query("SELECT e.id FROM exam_books e JOIN source_assets a ON a.document_id=e.source_document_id WHERE e.exam_code=? AND e.source_document_id=? AND e.year=? AND e.booklet_version <=> ? AND a.sha256=?", [exam.code, document.id, exam.year, exam.version, document.sha256]);
      if (books.length !== 1) throw new Error(`Imported source book mismatch: ${exam.code}`);
      const [questions] = await connection.query("SELECT id,question_number,source_page_number FROM questions WHERE exam_id=?", [books[0].id]);
      if (questions.length !== rows.length) throw new Error("Database question coverage mismatch");
      for (const row of rows) {
        const question = questions.find((q) => q.question_number === row.number);
        if (!question || question.source_page_number !== row.evidence.question_page) throw new Error("Database question source mismatch");
        const [pages] = await connection.query("SELECT id FROM source_pages WHERE id=? AND document_id=? AND text_sha256=?", [row.headingPage.id, document.id, row.headingPage.text_sha256]);
        if (pages.length !== 1) throw new Error("Database heading page integrity mismatch");
        const [existing] = await connection.query("SELECT method FROM question_section_classifications WHERE question_id=?", [question.id]);
        if (existing.length && existing[0].method !== method) throw new Error("Refusing to replace a different classification method");
        await connection.query(`INSERT INTO question_section_classifications (question_id,discipline_id,source_document_id,heading_page_id,source_sha256,heading_text_sha256,evidence_json,method) VALUES (?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE discipline_id=VALUES(discipline_id),source_document_id=VALUES(source_document_id),heading_page_id=VALUES(heading_page_id),source_sha256=VALUES(source_sha256),heading_text_sha256=VALUES(heading_text_sha256),evidence_json=VALUES(evidence_json),method=VALUES(method)`, [question.id, disciplineIds.get(row.slug), document.id, row.headingPage.id, document.sha256, row.headingPage.text_sha256, JSON.stringify(row.evidence), method]);
      }
    }
    await connection.commit();
    console.log(JSON.stringify(summary));
  } catch (error) { await connection.rollback(); throw error; }
  finally { await connection.end(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
