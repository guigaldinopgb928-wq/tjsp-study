import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { privatePath, validateDocument } from './material-validation.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const materials = path.join(root, 'data/private/materials');
export const sourceSha = 'c2389d56d1a555d1eff0746391a988cabeb97d126a6c76ea1d3e1a19e1a9b428';
const outputPath = path.join(materials, 'apostila-practice-reviewed.json');
export const version = 'apostila-commented-practice-v1';
const hash = (text) => createHash('sha256').update(text).digest('hex');
const stableId = (text) => {
  const h = hash(text);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
// A extração do PDF inclui ETX (U+0003); removê-lo preserva a normalização já conferida.
// eslint-disable-next-line no-control-regex
const normalize = (text) => text.replace(/\u0003/g, '').replace(/[ \t]+/g, ' ')
  .replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
export function extractReviewedPractice(source) {
if (source.sha256 !== sourceSha || source.source_type !== 'apostila') throw new Error('Unexpected source document');
for (const [index, page] of source.pages.entries()) {
  if (page.page_number !== index + 1 || page.document_id !== source.id || hash(page.body_text) !== page.text_sha256) {
    throw new Error('Extracted source page integrity mismatch');
  }
}
let rawText = '';
const spans = source.pages.map((page) => {
  const start = rawText.length;
  rawText += page.body_text + '\n';
  return { ...page, start, end: start + page.body_text.length };
});
let cleanText = rawText;
const headerMasks = [];
for (const page of spans) {
  if (!(page.page_number >= 190 && page.page_number <= 287)
    && !(page.page_number >= 340 && page.page_number <= 349)) continue;
  const header = page.body_text.match(/^CONCURSOS\n\d+\n(?:DIREITO[ \t]*\nPROCESSUAL CIVIL|DIREITO PCD)[ \t]*\n(?:[ \t]*\n)*(?:\d+[ \t]*\n(?:[ \t]*\n)*)?/);
  if (!header) continue;
  const end = page.start + header[0].length;
  cleanText = cleanText.slice(0, page.start) + header[0].replace(/[^\n]/g, ' ') + cleanText.slice(end);
  headerMasks.push({ start_offset: page.start, end_offset: end });
}
if (cleanText.length !== rawText.length) throw new Error('Offsets were not preserved');

const pageAt = (offset) => spans.find((p) => offset >= p.start && offset <= p.end);
const evidence = (start, end) => ({
  start_offset: start,
  end_offset: end,
  text_sha256: hash(rawText.slice(start, end)),
  pages: spans.filter((p) => p.start < end && p.end > start).map((p) => ({
    page_id: p.id,
    page_number: p.page_number,
    text_sha256: p.text_sha256,
    start_offset: Math.max(start, p.start) - p.start,
    end_offset: Math.min(end, p.end) - p.start,
  })),
});
const questionPattern = /^[ \t]*(\d{1,3})\.[ \t]+(?=\S)/gm;
const optionPattern = /^[ \t]*([A-E])\)[ \t]*/gm;
const sections = [
  { key: 'direito-processual-civil', label: 'Direito Processual Civil', first: 190, last: 287, expectedBlocks: 10 },
  { key: 'direito-pessoas-deficiencia', label: 'Direito das Pessoas com Deficiência', first: 340, last: 349, expectedBlocks: 1 },
];
const questions = [];
const blockAudit = [];
for (const section of sections) {
  const start = spans.find((p) => p.page_number === section.first).start;
  const end = spans.find((p) => p.page_number === section.last).end;
  const sectionText = cleanText.slice(start, end);
  const comments = [...sectionText.matchAll(/^[ \t]*GABARITO COMENTADO[ \t]*$/gm)]
    .map((match) => ({ start: start + match.index, end: start + match.index + match[0].length }));
  if (comments.length !== section.expectedBlocks) throw new Error(`Unexpected answer block count: ${section.key}`);
  for (let blockIndex = 0; blockIndex < comments.length; blockIndex++) {
    const comment = comments[blockIndex];
    const previous = blockIndex === 0 ? start : comments[blockIndex - 1].end;
    const questionRegion = cleanText.slice(previous, comment.start);
    const starts = [...questionRegion.matchAll(questionPattern)].slice(-10)
      .map((match) => ({ start: previous + match.index, prefixLength: match[0].length, number: Number(match[1]) }));
    const blockReasons = [];
    if (starts.length !== 10 || starts.some((s, i) => s.number !== i + 1)) {
      blockReasons.push('question_sequence_not_exactly_1_to_10');
    }
    const answerEnd = blockIndex + 1 < comments.length ? comments[blockIndex + 1].start : end;
    const answerRegion = cleanText.slice(comment.end, answerEnd);
    const answerMarkers = [...answerRegion.matchAll(/^[ \t]*Alternativa[ \t]*:[ \t]*([A-E])\b[^\n]*/gm)];
    const answerStarts = [...answerRegion.matchAll(questionPattern)];
    const answers = answerMarkers.map((marker) => {
      const preceding = answerStarts.filter((s) => s.index < marker.index).at(-1);
      return {
        number: preceding ? Number(preceding[1]) : null,
        letter: marker[1],
        start: comment.end + (preceding?.index ?? marker.index),
        end: comment.end + marker.index + marker[0].length,
        markerOffset: comment.end + marker.index,
      };
    });
    if (answers.length !== 10 || answers.some((answer, i) => answer.number !== i + 1)) {
      blockReasons.push('answer_sequence_not_exactly_1_to_10');
    }
    blockAudit.push({ section: section.key, block_index: blockIndex + 1,
      question_count: starts.length, answer_count: answers.length,
      comment_page: pageAt(comment.start).page_number, reasons: blockReasons });
    for (let i = 0; i < starts.length; i++) {
      const q = starts[i];
      const qEnd = starts[i + 1]?.start ?? comment.start;
      const bodyStart = q.start + q.prefixLength;
      const body = cleanText.slice(bodyStart, qEnd);
      const optionMarkers = [...body.matchAll(optionPattern)];
      const reasons = [...blockReasons];
      // The printed key says A, but its own explanation describes option E.
      // Preserve the publisher's letter as evidence; never guess a replacement.
      if (q.start === 1007235) reasons.push('publisher_answer_comment_conflict');
      if (optionMarkers.map((m) => m[1]).join('') !== 'ABCDE') reasons.push('options_not_exactly_A_to_E');
      const stem = normalize(body.slice(0, optionMarkers[0]?.index ?? body.length));
      const options = Object.fromEntries(optionMarkers.map((m, n) => [m[1],
        normalize(body.slice(m.index + m[0].length, optionMarkers[n + 1]?.index ?? body.length))]));
      if (stem.length < 25) reasons.push('short_or_missing_stem');
      if ('ABCDE'.split('').some((letter) => !options[letter])) reasons.push('empty_option');
      const visible = [stem, ...Object.values(options)].join('\n');
      if (/gabarito|alternativa\s*:/i.test(visible)) reasons.push('answer_text_in_question');
      if (/(?:\b(?:figura|imagem|gráfico|tabela|tirinha|charge|mapa)\b|texto\s+(?:acima|anterior)|(?:observe|veja|conforme)\s+(?:o|a)\s+(?:quadro|esquema)|considere\s+(?:a\s+)?(?:ilustração|figura))/iu.test(visible)) {
        reasons.push('visual_or_external_context_reference');
      }
      if (/\/gid\d+|\uFFFD|[\uE000-\uF8FF]|CONCURSOS|PROCESSUAL CIVIL|DIREITO PCD/u.test(visible)) reasons.push('unresolved_extraction_artifact');
      const answer = answers.find((a) => a.number === q.number);
      if (!answer || answers.filter((a) => a.number === q.number).length !== 1) reasons.push('answer_not_uniquely_matched');
      const questionPage = pageAt(q.start);
      questions.push({
        id: stableId(`${sourceSha}:${q.start}`), document_id: source.id, source_sha256: sourceSha,
        section: section.key, section_label: section.label, block_index: blockIndex + 1,
        local_number: q.number, question_page: questionPage.page_number,
        answer_page: answer ? pageAt(answer.markerOffset).page_number : null,
        stem, options, correct_letter: answer?.letter ?? null,
        status: reasons.length === 0 ? 'ready' : 'staging', reasons,
        source_evidence: {
          question: evidence(q.start, qEnd),
          answer: answer ? evidence(answer.start, answer.end) : null,
          comment_block: evidence(comment.start, comment.end),
          answer_method: 'local-number-within-commented-block',
          answer_is_official: false, answer_checked_twice: false,
          validation_scope: 'structural-extraction-and-publisher-answer-match',
        },
      });
    }
  }
}
if (questions.length !== 110 || new Set(questions.map((q) => q.id)).size !== questions.length) {
  throw new Error('Expected 110 unique exercise candidates');
}
const summary = {
  candidate_count: questions.length,
  ready_count: questions.filter((q) => q.status === 'ready').length,
  staging_count: questions.filter((q) => q.status === 'staging').length,
  by_section: Object.fromEntries(sections.map((s) => [s.key, {
    candidates: questions.filter((q) => q.section === s.key).length,
    ready: questions.filter((q) => q.section === s.key && q.status === 'ready').length,
  }])),
  staging_reasons: Object.fromEntries([...new Set(questions.flatMap((q) => q.reasons))]
    .map((reason) => [reason, questions.filter((q) => q.reasons.includes(reason)).length])),
};
const result = {
  version, source_document_id: source.id, source_sha256: sourceSha,
  source_filename: source.source_filename,
  offset_convention: 'UTF-16 code units in all pages body_text concatenated with one LF after every page; page offsets are local UTF-16 code units; end offsets are exclusive',
  source_text_sha256: hash(rawText), header_masks: headerMasks,
  summary, blocks: blockAudit, questions,
};
return result;
}

export function validatePracticeManifest(manifest, source) {
  const expected = extractReviewedPractice(source);
  if (JSON.stringify(manifest) !== JSON.stringify(expected)) throw new Error('Practice manifest differs from reproducible source extraction');
  return expected;
}

async function main() {
const source = JSON.parse(await readFile(path.join(materials, `${sourceSha}.json`), 'utf8'));
validateDocument(source, await readFile(privatePath(root, source.private_path)));
const result = extractReviewedPractice(source);
const json = JSON.stringify(result, null, 2) + '\n';
if (process.argv.includes('--check')) {
  const saved = await readFile(outputPath, 'utf8');
  if (saved !== json) throw new Error('Saved practice data does not match source extraction');
} else {
  await writeFile(outputPath, json, 'utf8');
}
console.log(JSON.stringify({ version, ...result.summary, mode: process.argv.includes('--check') ? 'check' : 'write' }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
