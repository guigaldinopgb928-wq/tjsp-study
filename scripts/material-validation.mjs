import { createHash } from "node:crypto";
import { isAbsolute, relative, resolve } from "node:path";

export const sha256 = (value) => createHash("sha256").update(value).digest("hex");
export function privatePath(root, value) {
  if (typeof value !== "string" || !value.startsWith("data/private/materials/") || isAbsolute(value)) throw new Error("Invalid private material path");
  const full = resolve(root, value);
  const within = relative(resolve(root, "data/private/materials"), full);
  if (within.startsWith("..") || isAbsolute(within)) throw new Error("Private material path escaped storage");
  return full;
}
export function validateDocument(document, raw) {
  if (sha256(raw) !== document.sha256 || raw.length !== document.size_bytes) throw new Error("Source PDF integrity mismatch");
  if (raw.subarray(0, 5).toString() !== "%PDF-") throw new Error("Source is not a PDF");
  if (!document.id || document.page_count !== document.pages?.length) throw new Error("Incomplete PDF page index");
  document.pages.forEach((page, index) => {
    if (page.document_id !== document.id || page.page_number !== index + 1) throw new Error("Page provenance mismatch");
    if (sha256(page.body_text) !== page.text_sha256 || [...page.body_text].length !== page.text_length) throw new Error("Extracted page integrity mismatch");
  });
}
export function validateExam(exam, documents) {
  const source = documents.get(exam.document_id);
  const answer = documents.get(exam.answer_document_id);
  if (!source || source.source_type !== "prova" || source.sha256 !== exam.source_sha256 || source.source_year !== exam.year) throw new Error("Exam source mismatch");
  if (exam.answer_document_id && (!answer || answer.source_type !== "gabarito_oficial" || answer.sha256 !== exam.answer_sha256 || answer.source_year !== exam.year)) throw new Error("Answer source mismatch");
  if (exam.questions.length !== exam.count) throw new Error("Incomplete question manifest");
  const numbers = new Set();
  const pages = new Map(source.pages.map((page) => [page.id, page]));
  for (const question of exam.questions) {
    if (numbers.has(question.question_number) || question.question_number < 1 || question.question_number > exam.count) throw new Error("Invalid or duplicate question number");
    numbers.add(question.question_number);
    if (!question.source_page_ids.length || !question.source_page_ids.some((id) => pages.get(id)?.page_number === question.source_page_number)) throw new Error("Question original page is missing");
    for (const id of question.source_page_ids) if (!pages.get(id)?.rendered_path) throw new Error("Question original image is missing");
    if (answer && !/^[A-E]$/.test(question.correct_letter ?? "")) throw new Error("Missing official answer");
    if (!answer && question.correct_letter) throw new Error("Answer without matching key");
  }
  for (const [number, letter] of Object.entries(exam.evidence.anchors ?? {})) {
    if (exam.questions.find((question) => question.question_number === Number(number))?.correct_letter !== letter) throw new Error("Booklet version anchor mismatch");
  }
}
