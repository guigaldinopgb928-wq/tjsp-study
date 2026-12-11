import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import mysql from 'mysql2/promise';
import { databaseConfig } from '../lib/database-config.mjs';
import { prepareCards, importCards } from '../scripts/import-curated-flashcards.mjs';

const require = createRequire(import.meta.url);
function loadTs(path, mocks = {}) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', code)(id => mocks[id] ?? require(id), loaded, loaded.exports);
  return loaded.exports;
}
const schedule = loadTs('../lib/flashcard-schedule.ts');
const downloads = JSON.parse(readFileSync(new URL('../data/curation/flashcard-downloads.json', import.meta.url), 'utf8'));
const catalog = loadTs('../lib/server/flashcard-catalog.ts', { '@/data/curation/flashcard-downloads.json': { default: downloads } });
const exporter = loadTs('../lib/flashcard-export.ts');
const apiError = (message, status) => globalThis.Response.json({ error: { message } }, { status });
const makeRoute = access => loadTs('../app/api/flashcards/route.ts', { '@/lib/server/study-api': { apiError, getAuthorizedAdmin: async () => access }, '@/lib/flashcard-schedule': schedule, '@/lib/server/flashcard-catalog': catalog });
const makeExportRoute = access => loadTs('../app/api/flashcards/export/route.ts', { '@/lib/server/study-api': { apiError, getAuthorizedAdmin: async () => access }, '@/lib/server/flashcard-catalog': catalog, '@/lib/flashcard-export': exporter });
const getRequest = query => ({ nextUrl: new URL(`http://localhost/api/flashcards?${query}`) });
const request = body => new globalThis.Request('http://localhost/api/flashcards', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });

test('24 cartões têm evidência textual e integridade do PDF em quatro matérias', async () => {
  const { cards } = await prepareCards();
  assert.equal(cards.length, 24);
  assert.equal(new Set(cards.map(card => card.subject)).size, 4);
  assert.equal(new Set(cards.map(card => card.id)).size, 24);
  for (const card of cards) { assert.ok(card.front.length < 160); assert.ok(card.back.length < 220); assert.ok(card.sourcePage.page_number > 0); }
});

test('intervalos reiniciam após esquecimento, crescem com recordação e têm limite', () => {
  const now = new Date('2026-10-29T12:00:00Z');
  const again = schedule.nextFlashcardReview('again', 60, 7, now);
  assert.equal(again.nextReviewAt.toISOString(), '2026-10-29T12:10:00.000Z');
  assert.equal(again.repetitions, 8);
  assert.equal(schedule.nextFlashcardReview('good', 0, 0, now).intervalDays, 1);
  assert.equal(schedule.nextFlashcardReview('easy', 0, 0, now).intervalDays, 4);
  assert.equal(schedule.nextFlashcardReview('good', 4, 2, now).intervalDays, 8);
  assert.equal(schedule.nextFlashcardReview('easy', 300, 20, now).intervalDays, 365);
});

test('GET e POST negam acesso antes de consultar dados e rejeitam payload inválido', async () => {
  for (const status of [401, 403, 503]) {
    const route = makeRoute({ response: apiError('Denied', status) });
    assert.equal((await route.GET()).status, status);
    assert.equal((await route.POST(null)).status, status);
    assert.equal((await makeExportRoute({ response: apiError('Denied', status) }).GET(getRequest('format=json'))).status, status);
  }
  const route = makeRoute({ userId: randomUUID(), db: { getConnection() { throw new Error('Must not query'); } } });
  for (const body of [{}, { id: randomUUID(), rating: 'good', repetitions: -1 }, { id: randomUUID(), rating: 'good', repetitions: 0, userId: randomUUID() }]) assert.equal((await route.POST(request(body))).status, 422);
  assert.equal((await route.GET(getRequest('page=-1'))).status, 422);
  assert.equal((await makeExportRoute({ userId: randomUUID(), db: {} }).GET(getRequest('format=exe'))).status, 422);
});

test('MySQL: catálogo idempotente, revisões persistentes, concorrência e isolamento por usuário', { skip: process.env.FLASHCARD_MYSQL_TEST !== '1' }, async () => {
  const config = databaseConfig();
  assert.ok(['localhost', '127.0.0.1'].includes(config.host));
  const pool = mysql.createPool({ ...config, database: 'tjspstudy_e2e', connectionLimit: 4 });
  const owner = randomUUID(), other = randomUUID();
  const input = await prepareCards();
  const connection = await pool.getConnection();
  try { await importCards(connection, input); await importCards(connection, input); } finally { connection.release(); }
  try {
    await pool.query("INSERT INTO profiles (id,email,display_name) VALUES (?,?,'Flashcard test'), (?,?,'Other test')", [owner, `${owner}@example.test`, other, `${other}@example.test`]);
    const route = makeRoute({ userId: owner, db: pool });
    const otherRoute = makeRoute({ userId: other, db: pool });
    const initial = await (await route.GET()).json();
    assert.ok(initial.cards.length >= 24);
    assert.equal(initial.cards.filter(card => input.cards.some(prepared => prepared.id === card.id)).length, 24);
    assert.equal(initial.cards.filter(card => card.due).length, initial.cards.length);
    assert.equal(initial.pagination.pageSize, 50);
    assert.ok(initial.cards.length <= 50);
    assert.ok(initial.summary.total >= initial.cards.length);
    assert.equal(initial.downloads.filter(item => item.kind === 'pdf').length, 12);
    assert.ok(initial.downloads.every(item => !('path' in item) && !('sha256' in item)));
    if (initial.pagination.hasNext) {
      const secondPage = await (await route.GET(getRequest('page=1'))).json();
      const firstIds = new Set(initial.cards.map(card => card.id));
      assert.ok(secondPage.cards.length > 0);
      assert.ok(secondPage.cards.every(card => !firstIds.has(card.id)));
      const last = await (await route.GET(getRequest(`page=${initial.pagination.totalPages - 1}`))).json();
      assert.equal(last.pagination.hasNext, false);
      assert.equal((last.pagination.page * 50) + last.cards.length, initial.summary.total);
    }
    const exportRoute = makeExportRoute({ userId: owner, db: pool });
    const allExport = await exportRoute.GET(getRequest('format=json'));
    assert.equal(allExport.status, 200);
    assert.match(allExport.headers.get('content-disposition'), /attachment/);
    assert.equal(allExport.headers.get('cache-control'), 'private, no-store');
    const all = await allExport.json();
    assert.equal(all.count, initial.summary.total);
    assert.equal(new Set(all.cards.map(card => card.id)).size, initial.summary.total);
    const filtered = await (await route.GET(getRequest('subject=Portugu%C3%AAs'))).json();
    assert.ok(filtered.cards.every(card => card.subject === 'Português'));
    const filteredExport = await (await exportRoute.GET(getRequest('format=json&subject=Portugu%C3%AAs'))).json();
    assert.equal(filteredExport.count, filtered.pagination.total);
    assert.ok(filteredExport.cards.every(card => card.subject === 'Português'));
    const received = all.cards.find(card => card.externalId === 'FC4000');
    if (received) {
      const searched = await (await route.GET(getRequest('q=FC4000'))).json();
      assert.equal(searched.pagination.total, 1);
      assert.equal(searched.cards[0].id, received.id);
    }
    const id = initial.cards[0].id;
    const attempts = await Promise.all([route.POST(request({ id, rating: 'good', repetitions: 0 })), route.POST(request({ id, rating: 'good', repetitions: 0 }))]);
    assert.deepEqual(attempts.map(result => result.status).sort(), [200, 409]);
    const reloaded = (await (await route.GET()).json()).cards.find(card => card.id === id);
    assert.equal(reloaded.repetitions, 1); assert.equal(reloaded.due, false); assert.equal(reloaded.intervalDays, 1);
    const otherCard = (await (await otherRoute.GET()).json()).cards.find(card => card.id === id);
    assert.equal(otherCard.repetitions, 0); assert.equal(otherCard.due, true);
    const dueOnly = await (await route.GET(getRequest('due=1'))).json();
    assert.equal(dueOnly.pagination.total, initial.summary.total - 1);
    assert.equal(dueOnly.cards.some(card => card.id === id), false);
    const [reviews] = await pool.query('SELECT COUNT(*) AS total FROM flashcard_reviews WHERE user_id=?', [owner]);
    assert.equal(Number(reviews[0].total), 1);
    assert.equal((await route.POST(request({ id: randomUUID(), rating: 'good', repetitions: 0 }))).status, 404);
    const second = await route.POST(request({ id, rating: 'again', repetitions: 1 }));
    assert.equal(second.status, 200); assert.equal((await second.json()).review.intervalDays, 0);
  } finally { await pool.query('DELETE FROM profiles WHERE id IN (?,?)', [owner, other]); await pool.end(); }
});
