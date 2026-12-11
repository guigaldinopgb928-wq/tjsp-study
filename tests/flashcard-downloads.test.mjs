import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import ts from 'typescript';
const require = createRequire(import.meta.url);
function loadTs(path, mocks = {}) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', code)(id => mocks[id] ?? require(id), loaded, loaded.exports);
  return loaded.exports;
}
const { exportFlashcards } = loadTs('../lib/flashcard-export.ts');
const downloads = JSON.parse(readFileSync(new URL('../data/curation/flashcard-downloads.json', import.meta.url), 'utf8'));
const manifest = JSON.parse(readFileSync(new URL('../data/curation/private-assets-manifest.json', import.meta.url), 'utf8'));
test('exports preserve Unicode, line breaks and quotes; spreadsheets cannot execute formulas', () => {
  const card = { id: 'sample', externalId: null, subject: 'Português', theme: 'Crase', topic: 'Uso de à', front: '=1+1', back: 'Linha "citada"\nà escola\tteste', sourceTitle: 'Apostila', page: 4, href: '/api/materials/doc#page=4', reviewStatus: 'recebido' };
  const csv = exportFlashcards([card], 'csv');
  assert.match(csv.body, /"'=1\+1"/);
  assert.match(csv.body, /"Linha ""citada""\nà escola\tteste"/);
  assert.ok(csv.body.startsWith('\uFEFF'));
  assert.equal(JSON.parse(exportFlashcards([card], 'json').body).cards[0].back, card.back);
  const anki = exportFlashcards([card], 'anki');
  assert.match(anki.body, /#html:false/);
  const record = anki.body.trimEnd().split('\n').filter(line => !line.startsWith('#'));
  assert.equal(record.length, 1);
  assert.equal(record[0].split('\t').length, 3);
  assert.match(record[0], /ainda não revisado/);
  assert.ok(record[0].startsWith('"[sample] =1+1"'));
  const repeated = exportFlashcards([card, { ...card, id: 'another' }], 'anki').body.split('\n').filter(line => line && !line.startsWith('#'));
  assert.notEqual(repeated[0].split('\t')[0], repeated[1].split('\t')[0]);
});
test('13 original flashcard files are private, integrity checked and present in cloud manifest', () => {
  assert.equal(downloads.length, 13);
  assert.equal(downloads.filter(file => file.kind === 'pdf').length, 12);
  assert.equal(new Set(downloads.map(file => file.id)).size, 13);
  for (const file of downloads) {
    assert.ok(file.path.startsWith('data/private/flashcard-downloads/'));
    const bytes = readFileSync(new URL(`../${file.path}`, import.meta.url));
    assert.equal(bytes.length, file.size);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256);
    assert.equal(manifest[file.path].sha256, file.sha256);
  }
});
test('original downloads authenticate first and only serve explicit manifest ids', async () => {
  let calls = 0;
  const apiError = (message, status) => globalThis.Response.json({ error: { message } }, { status });
  const route = access => loadTs('../app/api/flashcards/files/[fileId]/route.ts', {
    '@/data/curation/flashcard-downloads.json': { default: downloads },
    '@/lib/server/study-api': { apiError, getAuthorizedAdmin: async () => access },
    '@/lib/server/private-material': { materialResponse: async (_request, path, mime, sha) => { calls++; assert.ok(path.startsWith('data/private/flashcard-downloads/')); assert.equal(sha.length, 64); return new globalThis.Response('fixture', { headers: { 'Content-Type': mime, 'Cache-Control': 'private, no-store' } }); } },
  });
  for (const status of [401, 403, 503]) assert.equal((await route({ response: apiError('denied', status) }).GET({}, { params: Promise.resolve({ fileId: 'pacote-original' }) })).status, status);
  assert.equal(calls, 0);
  assert.equal((await route({ userId: 'owner' }).GET({}, { params: Promise.resolve({ fileId: '../secret' }) })).status, 404);
  assert.equal(calls, 0);
  const file = await route({ userId: 'owner' }).GET({}, { params: Promise.resolve({ fileId: 'pacote-original' }) });
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-type'), 'application/zip');
  assert.match(file.headers.get('content-disposition'), /attachment; filename="TJSP_4000/);
  assert.equal(calls, 1);
  const pdfId = downloads.find(item => item.kind === 'pdf').id;
  const preview = await route({ userId: 'owner' }).GET({ nextUrl: new URL('http://localhost/api/flashcards/files/pdf') }, { params: Promise.resolve({ fileId: pdfId }) });
  assert.match(preview.headers.get('content-disposition'), /^inline;/);
  assert.equal(preview.headers.get('content-type'), 'application/pdf');
  assert.equal(preview.headers.get('cache-control'), 'private, no-store');
  const download = await route({ userId: 'owner' }).GET({ nextUrl: new URL('http://localhost/api/flashcards/files/pdf?download=1') }, { params: Promise.resolve({ fileId: pdfId }) });
  assert.match(download.headers.get('content-disposition'), /^attachment;/);
});
