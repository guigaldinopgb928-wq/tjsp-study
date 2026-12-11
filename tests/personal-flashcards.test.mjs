import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import mysql from 'mysql2/promise';

const require = createRequire(import.meta.url);
function loadTs(path, mocks = {}) {
  const code = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', code)(id => mocks[id] ?? require(id), loaded, loaded.exports);
  return loaded.exports;
}
class LearningError extends Error { constructor(code, message, status) { super(message); Object.assign(this, { code, status }); } }
const source = { id: 'source-1', documentId: 'doc', page: 1, title: 'Apostila', excerpt: 'O verbo haver, no sentido de existir, é impessoal e fica no singular.', sha256: 'a'.repeat(64), extractionStatus: 'extraido', sourceType: 'apostila' };
const input = { subject: 'Português', theme: 'Verbo haver', count: 3 };
const cards = [1, 2, 3].map(number => ({ front: `Pergunta número ${number}?`, back: `Resposta completa ${number}.`, source_id: source.id, quote: source.excerpt }));
const makeService = (overrides = {}) => loadTs('../lib/server/personal-flashcards.ts', {
  '@/lib/server/ai-provider': { generateStructured: overrides.generate ?? (async options => ({ result: options.validate({ cards }), model: 'test-model' })) },
  '@/lib/server/learning-support': { LearningError, reserveAiUsage: overrides.reserve ?? (async () => {}) },
  '@/lib/server/study-retrieval': { retrieveSources: overrides.retrieve ?? (async () => [source]) },
});
const apiError = (message, status) => globalThis.Response.json({ error: { message } }, { status });
const schedule = loadTs('../lib/flashcard-schedule.ts');
const catalog = loadTs('../lib/server/flashcard-catalog.ts', { '@/data/curation/flashcard-downloads.json': { default: [] } });
const routeFor = access => loadTs('../app/api/flashcards/route.ts', { '@/lib/server/study-api': { apiError, getAuthorizedAdmin: async () => access }, '@/lib/flashcard-schedule': schedule, '@/lib/server/flashcard-catalog': catalog });
const request = body => new globalThis.Request('http://localhost/api/flashcards', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });

test('generated cards require exact count, distinct questions and literal evidence from allowed sources', () => {
  const service = makeService();
  const generation = service.flashcardGeneration(input, [source]);
  assert.equal(generation.validate({ cards }).cards.length, 3);
  assert.throws(() => generation.validate({ cards: cards.slice(1) }));
  assert.throws(() => generation.validate({ cards: [cards[0], cards[0], cards[2]] }), /duplicate_flashcard/);
  assert.throws(() => generation.validate({ cards: [{ ...cards[0], source_id: 'invented' }, ...cards.slice(1)] }), /unsupported_flashcard_source/);
  assert.throws(() => generation.validate({ cards: [{ ...cards[0], quote: 'Um trecho que não existe na fonte fornecida.' }, ...cards.slice(1)] }), /unsupported_flashcard_source/);
  assert.equal(service.personalFlashcardInput.safeParse({ ...input, userId: 'other' }).success, false);
  assert.equal(service.personalFlashcardInput.safeParse({ ...input, count: 100 }).success, false);
});

test('missing or changed sources stop generation before reserving usage or calling AI', async () => {
  let charged = 0, called = 0;
  for (const candidates of [[], [{ ...source, sourceType: 'prova' }], [source]]) {
    const service = makeService({ retrieve: async () => candidates, reserve: async () => { charged++; }, generate: async () => { called++; } });
    const db = { query: async sql => sql.includes('flashcard_catalog') ? [[{ subject: 'Português' }]] : [[]] };
    await assert.rejects(() => service.createPersonalFlashcards(db, 'owner', input), error => error.code === 'insufficient_flashcard_sources');
  }
  assert.equal(charged, 0); assert.equal(called, 0);
});

test('generation route authenticates before parsing and cannot accept an owner from payload', async () => {
  const service = makeService();
  const makeRoute = access => loadTs('../app/api/flashcards/generate/route.ts', { '@/lib/server/study-api': { apiError, getAuthorizedAdmin: async () => access }, '@/lib/server/personal-flashcards': service, '@/lib/server/learning-support': { learningError: () => apiError('failed', 503) } });
  assert.equal((await makeRoute({ response: apiError('denied', 401) }).POST(null)).status, 401);
  assert.equal((await makeRoute({ userId: 'owner' }).POST(request({ ...input, userId: 'other' }))).status, 422);
});

test('subject filters reject unrelated themes when no subject is selected', () => {
  assert.equal(catalog.flashcardFilters(new globalThis.URLSearchParams('theme=Crase')).theme, '');
  assert.equal(catalog.flashcardFilters(new globalThis.URLSearchParams('subject=Português&theme=Crase')).theme, 'Crase');
  const selected = catalog.flashcardSelection('owner', { subject: 'Português', theme: 'Crase', search: '', onlyDue: false, origin: 'personal' });
  assert.deepEqual(selected.values, ['owner', 'owner', 'Português', 'Crase', 'personal']);
});

test('MySQL: personal creation, owner-only catalog/export and concurrent review persistence', { skip: !process.env.MYSQL_TEST_URL }, async () => {
  const url = new URL(process.env.MYSQL_TEST_URL);
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
  assert.equal(url.pathname, '/tjspstudy_test');
  const pool = mysql.createPool({ uri: url.toString(), connectionLimit: 4 });
  const owner = randomUUID(), other = randomUUID();
  const catalogId = randomUUID();
  try {
    await pool.query("INSERT INTO profiles (id,email,display_name) VALUES (?,?,'Personal test'), (?,?,'Other test')", [owner, `${owner}@example.test`, other, `${other}@example.test`]);
    const [[page]] = await pool.query("SELECT p.id,p.document_id,p.page_number,p.text_sha256,p.body_text,d.title FROM source_pages p JOIN source_documents d ON d.id=p.document_id WHERE p.extraction_status='extraido' AND d.source_type='apostila' AND CHAR_LENGTH(p.body_text)>100 LIMIT 1");
    assert.ok(page, 'test database needs imported source pages');
    await pool.query("INSERT INTO flashcard_catalog (id,subject,front_md,back_md,source_page_id,source_sha256,page_text_sha256,evidence_excerpt,curation_method,display_order) VALUES (?,'Português','Pergunta de teste','Resposta de teste',?,?,?,'Evidência de teste','test',99999)", [catalogId, page.id, 'a'.repeat(64), page.text_sha256]);
    const actualSource = { ...source, documentId: page.document_id, page: page.page_number, sha256: page.text_sha256, excerpt: page.body_text.slice(0, 100), title: page.title };
    let chargedOwner;
    const service = makeService({ retrieve: async () => [actualSource], reserve: async (_db, userId) => { chargedOwner = userId; }, generate: async options => ({ result: options.validate({ cards: cards.map(card => ({ ...card, quote: actualSource.excerpt })) }), model: 'test-model' }) });
    const result = await service.createPersonalFlashcards(pool, owner, input);
    assert.equal(chargedOwner, owner); assert.equal(result.count, 3);
    const filters = { subject: '', theme: '', search: '', onlyDue: false, origin: 'personal' };
    assert.equal((await catalog.loadFlashcardPage(pool, owner, filters, 0)).pagination.total, 3);
    assert.equal((await catalog.loadFlashcardPage(pool, other, filters, 0)).pagination.total, 0);
    assert.equal((await catalog.loadFlashcardExport(pool, other, filters)).length, 0);
    const own = await catalog.loadFlashcardExport(pool, owner, filters);
    assert.equal(own.length, 3); assert.ok(own.every(card => card.reviewStatus === 'gerado_ia' && card.sourceQuote === actualSource.excerpt));
    const data = { id: result.ids[0], origin: 'personal', rating: 'good', repetitions: 0 };
    assert.equal((await routeFor({ userId: other, db: pool }).POST(request(data))).status, 404);
    const ownerRoute = routeFor({ userId: owner, db: pool });
    const reviews = await Promise.all([ownerRoute.POST(request(data)), ownerRoute.POST(request(data))]);
    assert.deepEqual(reviews.map(response => response.status).sort(), [200, 409]);
    const reloaded = (await catalog.loadFlashcardExport(pool, owner, filters)).find(card => card.id === data.id);
    assert.equal(reloaded.repetitions, 1); assert.equal(reloaded.intervalDays, 1); assert.equal(reloaded.due, false);
    const [[reviewCount]] = await pool.query('SELECT COUNT(*) AS total FROM personal_flashcard_reviews WHERE user_id=?', [owner]);
    assert.equal(Number(reviewCount.total), 1);
  } finally {
    await pool.query('DELETE FROM personal_flashcard_reviews WHERE user_id IN (?,?)', [owner, other]);
    await pool.query('DELETE FROM personal_flashcards WHERE user_id IN (?,?)', [owner, other]);
    await pool.query('DELETE FROM flashcard_catalog WHERE id=?', [catalogId]);
    await pool.query('DELETE FROM profiles WHERE id IN (?,?)', [owner, other]);
    await pool.end();
  }
});
