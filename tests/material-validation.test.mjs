import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { privatePath, sha256, validateDocument, validateExam } from "../scripts/material-validation.mjs";

const raw = Buffer.from("%PDF-1.7\nfixture");
function fixture() {
  const text = "A íntegra da página com enunciado e figura: 🙂";
  const source = { id: "doc", sha256: sha256(raw), size_bytes: raw.length, source_type: "prova", source_year: 2021, page_count: 1, pages: [{ id: "page", document_id: "doc", page_number: 1, body_text: text, text_sha256: sha256(text), text_length: [...text].length, rendered_path: "data/private/materials/source/page-1.png" }] };
  const key = { id: "key", sha256: "key-sha", source_type: "gabarito_oficial", source_year: 2021 };
  const exam = { document_id: "doc", source_sha256: source.sha256, answer_document_id: "key", answer_sha256: "key-sha", year: 2021, count: 1, evidence: { anchors: { 1: "D" } }, questions: [{ question_number: 1, source_page_number: 1, source_page_ids: ["page"], correct_letter: "D" }] };
  return { source, key, exam, documents: new Map([["doc", source], ["key", key]]) };
}
test("preserves unicode and validates original PDF/page integrity", () => {
  const { source } = fixture();
  validateDocument(source, raw);
  assert.throws(() => validateDocument(source, Buffer.from("%PDF-changed")), /integrity/);
  source.pages[0].body_text += " changed";
  assert.throws(() => validateDocument(source, raw), /page integrity/);
});
test("does not publish missing original pages or mismatched answer sources", () => {
  const { exam, documents, source, key } = fixture();
  validateExam(exam, documents);
  key.source_year = 2012;
  assert.throws(() => validateExam(exam, documents), /Answer source mismatch/);
  key.source_year = 2021;
  source.pages[0].rendered_path = null;
  assert.throws(() => validateExam(exam, documents), /image is missing/);
});
test("rejects candidate-only keys, duplicates and incomplete question sets", () => {
  const { exam, documents } = fixture();
  exam.questions[0].correct_letter = null;
  assert.throws(() => validateExam(exam, documents), /Missing official answer/);
  exam.questions[0].correct_letter = "A";
  assert.throws(() => validateExam(exam, documents), /anchor mismatch/);
  exam.questions[0].correct_letter = "D";
  exam.questions.push({ ...exam.questions[0] });
  assert.throws(() => validateExam(exam, documents), /Incomplete/);
  exam.count = 2;
  assert.throws(() => validateExam(exam, documents), /duplicate question/);
});
test("2013 without a corresponding key stays ungraded", () => {
  const { exam, documents } = fixture();
  exam.answer_document_id = null;
  assert.throws(() => validateExam(exam, documents), /Answer without matching key/);
  delete exam.questions[0].correct_letter;
  exam.evidence.anchors = {};
  validateExam(exam, documents);
});
test("rejects traversal and public storage paths", () => {
  assert.ok(privatePath(process.cwd(), "data/private/materials/hash.pdf").endsWith("hash.pdf"));
  assert.throws(() => privatePath(process.cwd(), "data/private/materials/../../../secret.env"), /escaped/);
  assert.throws(() => privatePath(process.cwd(), "public/questions.pdf"), /Invalid/);
});
