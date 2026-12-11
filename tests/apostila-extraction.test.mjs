import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extractReviewedPractice, sourceSha, validatePracticeManifest } from '../scripts/extract-reviewed-apostila-practice.mjs';
import { buildCandidateIndex } from '../scripts/index-apostila-exercises.mjs';

const source = JSON.parse(await readFile(new URL(`../data/private/materials/${sourceSha}.json`, import.meta.url), 'utf8'));
const manifest = JSON.parse(await readFile(new URL('../data/private/materials/apostila-practice-reviewed.json', import.meta.url), 'utf8'));
const hash = (text) => createHash('sha256').update(text).digest('hex');

test('published subset is reproducible and quarantine includes publisher key contradiction', () => {
  assert.deepEqual(extractReviewedPractice(source), manifest);
  assert.equal(manifest.summary.ready_count, 106);
  assert.equal(manifest.summary.staging_count, 4);
  const conflict = manifest.questions.find((q) => q.source_evidence.question.start_offset === 1007235);
  assert.equal(conflict.status, 'staging');
  assert.equal(conflict.correct_letter, 'A');
  assert.ok(conflict.reasons.includes('publisher_answer_comment_conflict'));
});

test('every published question is isolated from comments and exactly mapped to source evidence', () => {
  const raw = source.pages.map((p) => `${p.body_text}\n`).join('');
  for (const q of manifest.questions.filter((q) => q.status === 'ready')) {
    assert.deepEqual(Object.keys(q.options), ['A', 'B', 'C', 'D', 'E']);
    assert.doesNotMatch([q.stem, ...Object.values(q.options)].join('\n'), /gabarito|alternativa\s*:|CONCURSOS|\/gid\d+/i);
    const question = q.source_evidence.question;
    const answer = q.source_evidence.answer;
    assert.equal(hash(raw.slice(question.start_offset, question.end_offset)), question.text_sha256);
    assert.equal(hash(raw.slice(answer.start_offset, answer.end_offset)), answer.text_sha256);
    assert.ok(question.end_offset <= q.source_evidence.comment_block.start_offset);
    assert.match(raw.slice(answer.start_offset, answer.end_offset), new RegExp(`^\\s*${q.local_number}\\.\\s`));
    assert.match(raw.slice(answer.start_offset, answer.end_offset), new RegExp(`Alternativa\\s*:\\s*${q.correct_letter}\\b`));
  }
});

test('tampered text or answer cannot reuse a saved review', () => {
  for (const mutate of [
    (copy) => { copy.questions[0].stem += ' alterado'; },
    (copy) => { copy.questions[0].correct_letter = copy.questions[0].correct_letter === 'A' ? 'B' : 'A'; },
    (copy) => { copy.questions[0].options.E += ' truncado'; },
  ]) {
    const copy = globalThis.structuredClone(manifest);
    mutate(copy);
    assert.throws(() => validatePracticeManifest(copy, source), /differs from reproducible/);
  }
  const damagedSource = globalThis.structuredClone(source);
  damagedSource.pages[193].body_text += 'alterado';
  assert.throws(() => extractReviewedPractice(damagedSource), /integrity mismatch/);
});

test('missing local key quarantines the entire ambiguous block', () => {
  const altered = globalThis.structuredClone(source);
  const page = altered.pages[195];
  page.body_text = page.body_text.replace(/Alternativa\s*:\s*[A-E]/, 'Resposta indisponível');
  page.text_sha256 = hash(page.body_text);
  const result = extractReviewedPractice(altered);
  const block = result.questions.filter((q) => q.section === 'direito-processual-civil' && q.block_index === 1);
  assert.equal(block.length, 10);
  assert.ok(block.every((q) => q.status === 'staging' && q.reasons.includes('answer_sequence_not_exactly_1_to_10')));
});

test('broad staging inventory maps the reviewed subset once and preserves pending reasons', async () => {
  const { result } = await buildCandidateIndex();
  const candidates = result.documents.flatMap((d) => d.candidates);
  assert.equal(candidates.length, 1168);
  assert.equal(candidates.filter((c) => c.reviewed_extraction?.status === 'ready').length, 106);
  assert.equal(candidates.filter((c) => c.reviewed_extraction).length, 110);
  assert.equal(new Set(candidates.map((c) => c.id)).size, 1168);
  for (const c of candidates) {
    assert.ok(c.reasons.length > 0);
    assert.ok(c.evidence.end_offset > c.evidence.start_offset);
    assert.ok(c.evidence.pages.length > 0);
  }
});
