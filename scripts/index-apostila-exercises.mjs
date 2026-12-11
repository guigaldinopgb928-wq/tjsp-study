import "./load-env.mjs";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import { databaseConfig } from "../lib/database-config.mjs";
import { privatePath, validateDocument } from "./material-validation.mjs";
import { validatePracticeManifest } from "./extract-reviewed-apostila-practice.mjs";

export const version = "apostila-exercise-candidates-v1";
const hash = (text) => createHash("sha256").update(text).digest("hex");
const stableId = (text) => { const h = hash(text); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; };
const normalize = (text) => text.replace(/[ \t]+\n/g, "\n").trim();

export function indexDocumentCandidates(document) {
  let offset = 0;
  const pages = document.pages.map((page) => { const row = { ...page, start: offset, end: offset + page.body_text.length }; offset = row.end + 1; return row; });
  const text = pages.map((p) => p.body_text).join("\n");
  const pageAt = (position) => pages.find((p) => p.start <= position && position < p.end);
  const spans = (start, end) => pages.filter((p) => p.start < end && p.end > start).map((p) => ({ page_id: p.id, page_number: p.page_number, text_sha256: p.text_sha256, start_offset: Math.max(0, start - p.start), end_offset: Math.min(p.body_text.length, end - p.start) }));
  const optionMarkers = [...text.matchAll(/^[ \t]*([A-E])\)[ \t]*/gm)].map((match) => ({ letter: match[1], start: match.index, end: match.index + match[0].length }));
  const numberMarkers = [...text.matchAll(/^[ \t]*(\d{1,3})[ \t]*[.\-–)][ \t]+(?=\S)/gm)].map((match) => ({ number: Number(match[1]), start: match.index, end: match.index + match[0].length }));
  const keyMarkers = [...text.matchAll(/^[ \t]*GABARITOS?\b[^\n]*/gim)].map((match) => ({ start: match.index, end: match.index + match[0].length, raw: match[0] }));
  const candidates = []; const usedQuestionStarts = new Set(); const coveredOptions = new Set();
  for (let i = 0; i < optionMarkers.length; i++) {
    if (optionMarkers[i].letter !== "A") continue;
    const options = [optionMarkers[i]];
    for (let j = 1; j < 5 && optionMarkers[i + j]?.letter === "ABCDE"[j]; j++) options.push(optionMarkers[i + j]);
    if (options.length < 4) continue;
    options.forEach((o) => coveredOptions.add(o.start));
    const firstOption = options[0]; const lastOption = options.at(-1);
    const previousOption = optionMarkers[i - 1];
    const numbered = numberMarkers.findLast((n) => n.start < firstOption.start && n.start > (previousOption?.start ?? -1));
    const firstPage = pageAt(firstOption.start);
    const start = numbered?.start ?? Math.max(firstPage.start, text.lastIndexOf("\n\n", firstOption.start - 1));
    const nextNumber = numberMarkers.find((n) => n.start > lastOption.start);
    const nextKey = keyMarkers.find((k) => k.start > lastOption.start);
    const lastPage = pageAt(lastOption.start);
    const nextOption = optionMarkers[i + options.length];
    const possibleEnd = [nextNumber?.start, nextKey?.start, nextOption?.start, lastPage.end].filter((n) => n !== undefined && n > lastOption.end);
    const end = Math.min(...possibleEnd);
    const raw = text.slice(start, end); const visible = {};
    options.forEach((o, index) => { visible[o.letter] = normalize(text.slice(o.end, options[index + 1]?.start ?? end)); });
    const reasons = ["revisao_editorial_pendente"];
    if (!numbered) reasons.push("numero_local_ausente"); else usedQuestionStarts.add(numbered.start);
    if (options.length !== 5) reasons.push("quantidade_alternativas_diferente_de_cinco");
    if (/figura|imagem|gr[aá]fico|tabela|quadro|destacad|grifado|sublinhado|texto (?:acima|anterior)|fragmento|charge|tirinha/i.test(raw)) reasons.push("verificar_contexto_visual_ou_compartilhado");
    if (/gabarito|alternativa\s*[:=]|resposta correta|fundamenta[cç][aã]o/i.test(raw)) reasons.push("comentario_ou_resposta_no_segmento");
    if (end === lastPage.end) reasons.push("verificar_continuacao_na_pagina_seguinte");
    let candidateAnswer = null; let keyEvidence = null;
    if (numbered && nextKey && nextKey.start - end < 12) {
      const pairs = [...nextKey.raw.matchAll(/(?:^|[\s:;,])0*(\d{1,3})\s*[.\-–):]?\s*\(?([A-E])\)?(?=[\s;,.]|$)/g)];
      const matches = pairs.filter((p) => Number(p[1]) === numbered.number);
      const previousKey = keyMarkers.findLast((k) => k.start < start);
      const sameNumber = numberMarkers.filter((n) => n.start > (previousKey?.end ?? -1) && n.start < nextKey.start && n.number === numbered.number);
      if (matches.length === 1 && sameNumber.length === 1) {
        candidateAnswer = matches[0][2];
        keyEvidence = { excerpt: nextKey.raw, start_offset: nextKey.start, end_offset: nextKey.end, pages: spans(nextKey.start, nextKey.end) };
      }
    }
    if (!candidateAnswer) reasons.push("gabarito_local_nao_associado_automaticamente");
    candidates.push({ id: stableId(`${version}:${document.sha256}:option:${firstOption.start}`), kind: "multiple_choice_candidate", local_number: numbered?.number ?? null, page_pdf: pageAt(start)?.page_number ?? firstPage.page_number, stem_candidate: normalize(text.slice(numbered?.end ?? start, firstOption.start)), visible_options: visible, candidate_answer: candidateAnswer, raw_segment: raw, requires_validation: true, reasons, evidence: { source_document_id: document.id, source_sha256: document.sha256, start_offset: start, end_offset: end, first_option_offset: firstOption.start, raw_text_sha256: hash(raw), pages: spans(start, end), answer: keyEvidence } });
  }
  for (const numbered of numberMarkers) {
    if (usedQuestionStarts.has(numbered.start)) continue;
    const initial = text.slice(numbered.end, numbered.end + 200);
    if (!/^(?:complete|classifique|grife|sublinhe|responda|calcule|determine|escreva|transforme|reescreva|preencha|retire|identifique|destaque|leia)\b/i.test(initial)) continue;
    const nextNumber = numberMarkers.find((n) => n.start > numbered.start);
    const nextKey = keyMarkers.find((k) => k.start > numbered.start);
    const page = pageAt(numbered.start);
    const end = Math.min(nextNumber?.start ?? Infinity, nextKey?.start ?? Infinity, page.end);
    const raw = text.slice(numbered.start, end);
    if (optionMarkers.some((o) => o.start >= numbered.start && o.start < end)) continue;
    candidates.push({ id: stableId(`${version}:${document.sha256}:open:${numbered.start}`), kind: "open_exercise_candidate", local_number: numbered.number, page_pdf: page.page_number, stem_candidate: normalize(text.slice(numbered.end, end)), visible_options: {}, candidate_answer: null, raw_segment: raw, requires_validation: true, reasons: ["revisao_editorial_pendente", "exercicio_aberto_ou_instrucao_a_confirmar"], evidence: { source_document_id: document.id, source_sha256: document.sha256, start_offset: numbered.start, end_offset: end, raw_text_sha256: hash(raw), pages: spans(numbered.start, end), answer: null } });
  }
  candidates.sort((a, b) => a.evidence.start_offset - b.evidence.start_offset);
  return { document_id: document.id, source_sha256: document.sha256, title: document.title, page_count: document.page_count, summary: { candidates: candidates.length, multiple_choice_five: candidates.filter((c) => Object.keys(c.visible_options).length === 5).length, multiple_choice_four: candidates.filter((c) => Object.keys(c.visible_options).length === 4).length, open_candidates: candidates.filter((c) => c.kind === "open_exercise_candidate").length, direct_key_candidates: candidates.filter((c) => c.candidate_answer).length, option_markers: optionMarkers.length, unmatched_option_markers: optionMarkers.filter((o) => !coveredOptions.has(o.start)).length, pages_with_candidates: new Set(candidates.map((c) => c.page_pdf)).size }, candidates };
}

export async function buildCandidateIndex(root = process.cwd()) {
  const materialRoot = join(root, "data/private/materials");
  const index = JSON.parse(await readFile(join(materialRoot, "index.json"), "utf8"));
  const result = { version, scope: "Candidatos identificados por alternativas A–E/A–D ou instrução numerada; pode incluir exemplos e não representa o total de exercícios da apostila.", offset_convention: "UTF-16 code units in pages body_text joined by LF; page offsets are local; end offsets exclusive", documents: [] };
  const documents = [];
  for (const item of index.documents.filter((d) => d.source_type === "apostila")) {
    if (!/^[a-f0-9]{64}$/.test(item.sha256)) throw new Error("Invalid source digest");
    const document = JSON.parse(await readFile(join(materialRoot, `${item.sha256}.json`), "utf8"));
    validateDocument(document, await readFile(privatePath(root, document.private_path)));
    documents.push(document); result.documents.push(indexDocumentCandidates(document));
  }
  const reviewed = JSON.parse(await readFile(join(materialRoot, "apostila-practice-reviewed.json"), "utf8"));
  const source = documents.find((document) => document.id === reviewed.source_document_id);
  if (!source) throw new Error("Reviewed practice source is missing from inventory");
  validatePracticeManifest(reviewed, source);
  for (const entry of result.documents) {
    for (const candidate of entry.candidates) {
      const matches = reviewed.questions.filter((q) => q.document_id === entry.document_id
        && candidate.evidence.first_option_offset >= q.source_evidence.question.start_offset
        && candidate.evidence.first_option_offset < q.source_evidence.question.end_offset);
      if (matches.length > 1) throw new Error("Ambiguous reviewed candidate mapping");
      const match = matches[0];
      candidate.reviewed_extraction = match ? { question_id: match.id, status: match.status, reasons: match.reasons, version: reviewed.version } : null;
    }
    entry.summary.ready_for_import = entry.candidates.filter((c) => c.reviewed_extraction?.status === "ready").length;
    entry.summary.pending_review = entry.candidates.length - entry.summary.ready_for_import;
  }
  const mapped = result.documents.flatMap((entry) => entry.candidates).filter((c) => c.reviewed_extraction);
  if (mapped.length !== reviewed.questions.length || new Set(mapped.map((c) => c.reviewed_extraction.question_id)).size !== mapped.length) {
    throw new Error("Reviewed subset not mapped one-to-one to broader inventory");
  }
  return { result, documents, reviewed };
}

export async function importCandidateIndex(db, result, documents) {
  for (const entry of result.documents) {
    const document = documents.find((d) => d.id === entry.document_id);
    await db.query("INSERT IGNORE INTO staged_files (id,relative_path,filename,source_kind,sha256,size_bytes) VALUES (?,?,?,?,?,?)", [stableId(`staged-apostila:${document.sha256}`), document.private_path, document.source_filename, "apostila", document.sha256, document.size_bytes]);
    const [files] = await db.query("SELECT id,sha256 FROM staged_files WHERE relative_path=?", [document.private_path]);
    if (files.length !== 1 || files[0].sha256 !== document.sha256) throw new Error("Staging source identity mismatch");
    for (const [ordinal, candidate] of entry.candidates.entries()) {
      // Inventory records stay pending until the exact reviewed text is published by the dedicated importer.
      await db.query(`INSERT INTO staging_question_candidates (id,source_file_id,source_year,question_number,booklet_version,page_pdf,source_column,raw_segment,visible_options,candidate_answer,requires_validation,validation_status,raw_payload) VALUES (?,?,NULL,?,NULL,?,'apostila_pdf',?,?,?,1,'pendente',?) ON DUPLICATE KEY UPDATE raw_segment=VALUES(raw_segment),visible_options=VALUES(visible_options),candidate_answer=VALUES(candidate_answer),raw_payload=VALUES(raw_payload)`, [candidate.id, files[0].id, ordinal + 1, candidate.page_pdf, candidate.raw_segment, JSON.stringify(candidate.visible_options), candidate.candidate_answer, JSON.stringify({ ...candidate, parser_version: version })]);
    }
  }
}

async function main() {
  const materialRoot = join(process.cwd(), "data/private/materials");
  const { result, documents } = await buildCandidateIndex();
  await writeFile(join(materialRoot, "apostila-exercises-index.json"), JSON.stringify(result, null, 2));
  if (process.argv.includes("--import")) {
    const db = await mysql.createConnection(databaseConfig());
    try {
      await db.beginTransaction();
      await importCandidateIndex(db, result, documents);
      await db.commit();
    } catch (error) { await db.rollback(); throw error; }
    finally { await db.end(); }
  }
  console.log(JSON.stringify({ version, imported_staging: process.argv.includes("--import"), documents: result.documents.map(({ document_id, title, page_count, summary }) => ({ document_id, title, page_count, ...summary })) }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
