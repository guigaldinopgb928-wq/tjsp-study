import "./load-env.mjs";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import { join } from "node:path";
import mysql from "mysql2/promise";
import { databaseConfig } from "../lib/database-config.mjs";
import { privatePath, sha256 } from "./material-validation.mjs";

const root = process.cwd();
const manifest = JSON.parse(await readFile(join(root, "data/private/materials/exams-validated.json"), "utf8"));
const index = JSON.parse(await readFile(join(root, "data/private/materials/index.json"), "utf8"));
const transcriptions = JSON.parse(await readFile(join(root, "data/private/materials/questions-transcribed.json"), "utf8"));
const connection = await mysql.createConnection(databaseConfig());
try {
  let checkedPages = 0;
  let checkedQuestions = 0;
  for (const document of index.documents) {
    const [assets] = await connection.query("SELECT * FROM source_assets WHERE document_id=?", [document.id]);
    assert.equal(assets.length, 1);
    const [pages] = await connection.query("SELECT * FROM source_pages WHERE document_id=? ORDER BY page_number", [document.id]);
    assert.equal(pages.length, document.page_count);
    assert.equal(sha256(await readFile(privatePath(root, assets[0].private_path))), document.sha256);
    for (const [i, page] of pages.entries()) {
      assert.equal(page.page_number, i + 1);
      assert.equal(sha256(page.body_text), page.text_sha256);
      if (page.rendered_path) await access(privatePath(root, page.rendered_path));
      checkedPages += 1;
    }
  }
  for (const exam of manifest.exams) {
    const [exams] = await connection.query("SELECT * FROM exam_books WHERE source_document_id=? AND booklet_version <=> ?", [exam.document_id, exam.version]);
    assert.equal(exams.length, 1, `Duplicate exam ${exam.year}`);
    const [questions] = await connection.query("SELECT q.*, a.correct_letter, a.source_document_id AS answer_source FROM questions q LEFT JOIN answer_keys a ON a.question_id=q.id WHERE q.exam_id=? ORDER BY q.question_number", [exams[0].id]);
    assert.equal(questions.length, exam.count);
    for (const question of questions) {
      const expected = exam.questions.find((item) => item.question_number === question.question_number);
      assert.ok(expected);
      const [verified] = await connection.query('SELECT source_sha256,content_sha256,evidence_json FROM question_transcriptions WHERE question_id=?',[question.id]);
      if (verified[0]) {
        const source = transcriptions.exams.find(item=>item.document_id===exam.document_id);
        const text = source?.questions.find(item=>item.question_number===question.question_number);
        assert.ok(text);
        assert.equal(question.image_required, 0);
        assert.equal(question.stem,[...text.passages,text.stem].filter(Boolean).join('\n\n'));
        assert.equal(verified[0].source_sha256,source.source_sha256);
        assert.equal(verified[0].content_sha256,text.content_sha256);
        const [actualOptions]=await connection.query('SELECT option_letter,option_text FROM question_options WHERE question_id=? ORDER BY option_letter',[question.id]);
        assert.deepEqual(Object.fromEntries(actualOptions.map(option=>[option.option_letter,option.option_text])),text.options);
        for(const figure of text.figures){
          assert.match(figure.private_path,/^data\/private\/question-figures\/[a-f0-9]{64}\.png$/);
          assert.equal(sha256(await readFile(join(root,figure.private_path))),figure.sha256);
        }
      } else assert.equal(question.image_required, 1);
      assert.equal(question.ingestion_status, exam.answer_document_id ? "revisado" : "consultavel");
      assert.equal(question.correct_letter ?? null, expected.correct_letter ?? null);
      assert.equal(question.answer_source ?? null, exam.answer_document_id);
      const [options] = await connection.query("SELECT option_letter FROM question_options WHERE question_id=? ORDER BY option_letter", [question.id]);
      assert.equal(options.map((option) => option.option_letter).join(""), "ABCDE");
      const [sources] = await connection.query("SELECT source_page_id FROM question_source_pages WHERE question_id=? ORDER BY display_order", [question.id]);
      assert.deepEqual(sources.map((source) => source.source_page_id), expected.source_page_ids);
      checkedQuestions += 1;
    }
  }
  console.log(JSON.stringify({ integrity: "verified", documents: index.documents.length, pages: checkedPages, questions: checkedQuestions }));
} finally { await connection.end(); }
