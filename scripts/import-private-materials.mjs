import "./load-env.mjs";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import mysql from "mysql2/promise";
import { databaseConfig } from "../lib/database-config.mjs";
import { privatePath, validateDocument, validateExam } from "./material-validation.mjs";

const root = process.cwd();
const materialRoot = join(root, "data/private/materials");
const stableId = (value) => {
  const h = createHash("sha256").update(value).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const index = JSON.parse(await readFile(join(materialRoot, "index.json"), "utf8"));
const documents = new Map();
for (const item of index.documents) {
  if (!/^[a-f0-9]{64}$/.test(item.sha256)) throw new Error("Invalid PDF digest");
  const document = JSON.parse(await readFile(join(materialRoot, `${item.sha256}.json`), "utf8"));
  validateDocument(document, await readFile(privatePath(root, document.private_path)));
  for (const page of document.pages) {
    if (page.rendered_path) {
      const png = await readFile(privatePath(root, page.rendered_path));
      if (png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new Error("Invalid original-page image");
    }
  }
  documents.set(document.id, document);
}
const examManifest = JSON.parse(await readFile(join(materialRoot, "exams-validated.json"), "utf8"));
if (examManifest.version !== "original-pages-v1") throw new Error("Unsupported exam source manifest");
for (const exam of examManifest.exams) validateExam(exam, documents);
const result = { documents: documents.size, pages: [...documents.values()].reduce((n, d) => n + d.page_count, 0), exams: examManifest.exams.length, playable_questions: examManifest.exams.filter((exam) => exam.answer_document_id).reduce((n, exam) => n + exam.count, 0), consultable_questions: examManifest.exams.filter((exam) => !exam.answer_document_id).reduce((n, exam) => n + exam.count, 0), warnings: examManifest.warnings };
if (process.argv.includes("--dry-run")) {
  console.log(JSON.stringify({ ...result, integrity: "verified", dry_run: true }));
} else {
  const connection = await mysql.createConnection(databaseConfig());
  try {
    for (const document of documents.values()) {
      await connection.beginTransaction();
      try {
        await connection.query(`INSERT INTO source_documents (id,title,source_type,source_year,source_filename,license_type,verified_at) VALUES (?,?,?,?,?,'uso_privado',CURRENT_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE title=VALUES(title), source_type=VALUES(source_type), source_year=VALUES(source_year), source_filename=VALUES(source_filename)`, [document.id, document.title, document.source_type, document.source_year, document.source_filename]);
        await connection.query(`INSERT INTO source_assets (document_id,sha256,private_path,size_bytes,page_count,extraction_version) VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE private_path=VALUES(private_path),size_bytes=VALUES(size_bytes),page_count=VALUES(page_count),extraction_version=VALUES(extraction_version),indexed_at=CURRENT_TIMESTAMP(3)`, [document.id, document.sha256, document.private_path, document.size_bytes, document.page_count, document.extraction_version]);
        for (const page of document.pages) {
          await connection.query(`INSERT INTO source_pages (id,document_id,page_number,body_text,text_sha256,text_length,extraction_status,has_visual,rendered_path) VALUES (?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE body_text=VALUES(body_text),text_sha256=VALUES(text_sha256),text_length=VALUES(text_length),extraction_status=VALUES(extraction_status),has_visual=VALUES(has_visual),rendered_path=VALUES(rendered_path)`, [page.id, document.id, page.page_number, page.body_text, page.text_sha256, page.text_length, page.extraction_status, page.has_visual ? 1 : 0, page.rendered_path]);
        }
        await connection.commit();
      } catch (error) { await connection.rollback(); throw error; }
    }
    for (const exam of examManifest.exams) {
      await connection.beginTransaction();
      try {
        const [existing] = await connection.query("SELECT id FROM exam_books WHERE year=? AND booklet_version <=> ? LIMIT 1", [exam.year, exam.version]);
        const examId = existing[0]?.id ?? stableId(`exam:${exam.code}:${exam.version ?? "none"}`);
        const playable = Boolean(exam.answer_document_id);
        await connection.query(`INSERT INTO exam_books (id,year,exam_code,exam_name,booklet_version,question_count,source_document_id,answer_document_id,ingestion_status,answer_match_status) VALUES (?,?,?,'TJ-SP Escrevente',?,?,?,?,?,?) ON DUPLICATE KEY UPDATE exam_code=VALUES(exam_code),question_count=VALUES(question_count),source_document_id=VALUES(source_document_id),answer_document_id=VALUES(answer_document_id),ingestion_status=VALUES(ingestion_status),answer_match_status=VALUES(answer_match_status)`, [examId, exam.year, exam.code, exam.version, exam.count, exam.document_id, exam.answer_document_id, playable ? "validado" : "consultavel", playable ? "conferido_por_ancoras" : "sem_gabarito"]);
        if (playable) await connection.query(`INSERT INTO exam_source_checks (exam_id,source_sha256,answer_sha256,booklet_version,exam_date,evidence_json) VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE source_sha256=VALUES(source_sha256),answer_sha256=VALUES(answer_sha256),booklet_version=VALUES(booklet_version),exam_date=VALUES(exam_date),evidence_json=VALUES(evidence_json),checked_at=CURRENT_TIMESTAMP(3)`, [examId, exam.source_sha256, exam.answer_sha256, exam.version, exam.date, JSON.stringify(exam.evidence)]);
        for (const question of exam.questions) {
          const [found] = await connection.query("SELECT id FROM questions WHERE exam_id=? AND question_number=?", [examId, question.question_number]);
          const questionId = found[0]?.id ?? stableId(`question:${examId}:${question.question_number}`);
          const [transcribed] = await connection.query('SELECT question_id FROM question_transcriptions WHERE question_id=?',[questionId]);
          const stem = `Questão ${question.question_number}. Leia o enunciado e as alternativas nas páginas originais abaixo. A página principal é a ${question.source_page_number}; as demais preservam textos de apoio e continuações.`;
          if (!transcribed.length) {
          await connection.query(`INSERT INTO questions (id,exam_id,question_number,stem,source_page_number,source_column,image_required,ingestion_status) VALUES (?,?,?,?,?,'original_pdf',1,?) ON DUPLICATE KEY UPDATE stem=VALUES(stem),source_page_number=VALUES(source_page_number),source_column=VALUES(source_column),image_required=1,ingestion_status=VALUES(ingestion_status)`, [questionId, examId, question.question_number, stem, question.source_page_number, playable ? "revisado" : "consultavel"]);
          for (const letter of "ABCDE") await connection.query(`INSERT INTO question_options (id,question_id,option_letter,option_text) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE option_text=VALUES(option_text)`, [stableId(`option:${questionId}:${letter}`), questionId, letter, `Alternativa ${letter}`]);
          }
          await connection.query("DELETE FROM question_source_pages WHERE question_id=?", [questionId]);
          for (const [order, pageId] of question.source_page_ids.entries()) await connection.query("INSERT INTO question_source_pages (question_id,source_page_id,display_order) VALUES (?,?,?)", [questionId, pageId, order]);
          if (playable) {
            await connection.query(`INSERT INTO answer_keys (question_id,correct_letter,source_document_id,is_official,checked_twice,checked_at) VALUES (?,?,?,1,1,CURRENT_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE correct_letter=VALUES(correct_letter),source_document_id=VALUES(source_document_id),is_official=1,checked_twice=1,checked_at=CURRENT_TIMESTAMP(3)`, [questionId, question.correct_letter, exam.answer_document_id]);
          } else {
            await connection.query("DELETE FROM answer_keys WHERE question_id=?", [questionId]);
          }
        }
        await connection.commit();
      } catch (error) { await connection.rollback(); throw error; }
    }
    await mkdir(join(root, "data/reports"), { recursive: true });
    await writeFile(join(root, "data/reports/private-import-result.json"), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result));
  } finally { await connection.end(); }
}
