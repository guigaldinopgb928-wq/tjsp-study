import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const corpus = JSON.parse(readFileSync(new URL('../data/curation/radar-corpus.json', import.meta.url), 'utf8'));
const guide = JSON.parse(readFileSync(new URL('../data/curation/study-topics.json', import.meta.url), 'utf8'));
const module = { exports: {} };
new Function('require', 'module', 'exports', ts.transpileModule(readFileSync(new URL('../lib/server/radar.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(name => { assert.equal(name, '@/data/curation/radar-corpus.json'); return corpus; }, module, module.exports);
const { buildRadarSnapshot, loadRadar } = module.exports;
const rows = corpus.questions.map((q, index) => ({ id: `q-${index}`, document_id: q.documentId, question_number: q.number, year: q.year, source_sha256: q.sourceSha256, asset_sha256: q.sourceSha256, content_sha256: q.contentSha256 }));
const syllabus = guide.topics.map(topic => ({ id: topic.id, subject: topic.subject, theme: topic.theme, syllabus_ref: topic.syllabusRef, syllabus_excerpt: topic.syllabusExcerpt, document_id: guide.edital.documentId, page_number: topic.syllabusPage }));

test('Radar preserva os cinco anos reais, 500 questões e todos os 125 temas do edital', () => {
  const result = buildRadarSnapshot(rows, syllabus, [], []);
  assert.equal(result.totalQuestions, 500); assert.equal(result.totalExams, 5); assert.equal(result.excludedQuestions, 0);
  assert.deepEqual(result.years.map(year => year.year), [2014, 2015, 2017, 2018, 2021]);
  assert.equal(result.subjects.reduce((n, subject) => n + subject.topics.length, 0), 125);
  assert.ok(result.topicIdentifiedQuestions > 0 && result.topicIdentifiedQuestions < 500);
  const portugues = result.subjects.find(subject => subject.name === 'Português');
  assert.equal(portugues.topics.length, 27); assert.ok(portugues.topics.some(topic => topic.questionCount === 0));
});
test('Percentual usa matéria, temas são não exclusivos e exemplos apontam para evidência original', () => {
  const result = buildRadarSnapshot(rows, syllabus, [], []);
  for (const subject of result.subjects) for (const topic of subject.topics) {
    assert.equal(topic.frequencyPercent, subject.questionCount ? Math.round(topic.questionCount / subject.questionCount * 1000) / 10 : null);
    assert.equal(topic.years.reduce((n, year) => n + year.questions, 0), topic.questionCount);
    for (const example of topic.examples) {
      const original = corpus.questions.find(q => q.year === example.year && q.number === example.number);
      assert.equal(example.href, `/api/materials/${original.documentId}#page=${original.page}`);
      assert.equal(example.evidence, original.topics.find(match => match.topicId === topic.id).evidence);
    }
  }
});
test('Fonte, texto ou ano divergentes são excluídos, não contados como zero acertos', () => {
  for (const field of ['source_sha256', 'asset_sha256', 'content_sha256', 'year']) {
    const changed = rows.map((row, index) => index === 0 ? { ...row, [field]: 'changed' } : row);
    const result = buildRadarSnapshot(changed, syllabus, [], []);
    assert.equal(result.totalQuestions, 499); assert.equal(result.excludedQuestions, 1);
  }
});
test('Não duplica questão nem atribui tema inexistente no edital cadastrado', () => {
  const question = corpus.questions.find(q => q.topics.length > 1);
  const result = buildRadarSnapshot(rows, [], [], [], [question, question]);
  assert.equal(result.totalQuestions, 1); assert.equal(result.topicIdentifiedQuestions, 0);
});
test('Desempenho contabiliza repetições da questão, sem multiplicar o total da matéria por temas', () => {
  const index = corpus.questions.findIndex(q => q.subject === 'Português' && q.topics.length > 1);
  const result = buildRadarSnapshot(rows, syllabus, [{ question_id: rows[index].id, responses: 3, correct: 1 }, { question_id: 'outside-corpus', responses: 100, correct: 100 }], []);
  const subject = result.subjects.find(item => item.name === 'Português');
  assert.equal(subject.responses, 3); assert.equal(subject.correct, 1); assert.equal(subject.accuracyPercent, 33.3);
  for (const match of corpus.questions[index].topics) {
    const topic = subject.topics.find(item => item.id === match.topicId);
    assert.equal(topic.responses, 3); assert.equal(topic.correct, 1);
  }
});
test('Seção conjunta é declarada e não duplica o total global de questões', () => {
  const result = buildRadarSnapshot(rows, syllabus, [], []);
  const combined = corpus.questions.filter(q => q.subject === 'Atualidades e Direitos das Pessoas com Deficiência');
  assert.ok(combined.length > 0);
  assert.equal(result.subjects.find(s => s.name === 'Direitos das Pessoas com Deficiência').combinedSection, true);
  assert.equal(result.totalQuestions, new Set(corpus.questions.map(q => `${q.documentId}:${q.number}`)).size);
});
test('Consulta de desempenho é privada e inclui confirmadas de tentativas em andamento', async () => {
  let personalQueries = 0;
  const db = { async query(sql, args) {
    if (sql.includes('FROM questions q')) { assert.match(sql, /question_transcriptions/); assert.match(sql, /source_assets/); return [rows]; }
    if (sql.includes('FROM study_topics t')) { assert.match(sql, /source_type='edital'/); return [syllabus]; }
    if (sql.includes('FROM attempt_answers aa')) {
      personalQueries++; assert.match(sql, /a.user_id=\?/); assert.deepEqual(args, ['owner']);
      assert.match(sql, /a.status='corrigido' OR aa.confirmed_at IS NOT NULL/);
      assert.match(sql, /aa.selected_letter IS NOT NULL AND aa.is_correct IS NOT NULL/);
      return [[{ question_id: rows[0].id, responses: 1, correct: 0 }]];
    }
    if (sql.includes('FROM source_documents')) return [[]];
    assert.fail(sql);
  } };
  const result = await loadRadar(db, 'owner');
  assert.equal(personalQueries, 1); assert.equal(result.subjects.find(item => item.name === 'Português').responses, 1);
});
