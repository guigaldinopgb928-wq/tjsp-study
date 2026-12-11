import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(file, mocks = {}) {
  const output = { exports: {} };
  const source = readFileSync(new URL(file, import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("require", "module", "exports", code)(id => mocks[id] ?? require(id), output, output.exports);
  return output.exports;
}

test("treinamento usa todo o banco elegível, não repete IDs e retoma a ordem congelada", async () => {
  const owner = randomUUID(), sourceA = randomUUID(), sourceB = randomUUID();
  const questions = Array.from({ length: 80 }, (_, index) => ({
    id: randomUUID(), exam_id: index < 40 ? sourceA : sourceB, question_number: index + 1,
    stem: `Pergunta ${index + 1}`, topic_id: null, source_page_number: 1,
    difficulty: null, ingestion_status: "revisado", image_required: false,
    exam_books: { year: index < 40 ? 2021 : null, exam_name: index < 40 ? "Prova" : "Apostila", source_type: index < 40 ? "prova" : "apostila", booklet_version: 1 },
    question_options: [..."ABCDE"].map(letter => ({ option_letter: letter, option_text: `Opção ${letter}` })), source_pages: [], figures: [],
  }));
  const originalById = new Map(questions.map(q => [q.id, q]));
  let pool = [...questions, questions[0]], currentOwner = owner, catalogReads = 0;
  const attempts = new Map(), items = new Map();
  const db = { async query(sql, values) {
    if (sql.startsWith("INSERT INTO attempts")) {
      const [id, userId, examId, mode, started, deadline, limit, seed, , count] = values;
      attempts.set(id, { id, user_id: userId, exam_id: examId, mode, status: "em_andamento", started_at: started, deadline_at: deadline, time_limit_seconds: limit, random_seed: seed, question_count: count });
      return [{}];
    }
    if (sql.startsWith("INSERT INTO attempt_items")) {
      for (const [, attemptId, questionId, position, , disciplineName] of values[0]) {
        items.set(attemptId, [...(items.get(attemptId) ?? []), { ...originalById.get(questionId), question_id: questionId, position, discipline_name: disciplineName }]);
      }
      return [{}];
    }
    if (sql.includes("FROM attempts WHERE id = ?")) { const row = attempts.get(values[0]); return [row?.user_id === values[1] ? [row] : []]; }
    if (sql.includes("FROM attempt_items ai")) return [items.get(values[0]) ?? []];
    if (sql.includes("FROM attempt_answers WHERE attempt_id")) return [[]];
    throw Error(`Unexpected query: ${sql.slice(0, 60)}`);
  } };
  const api = load("../lib/server/study-api.ts", { "@/lib/auth": {}, "@/lib/db": {} });
  class AttemptError extends Error { constructor(message, status, code) { super(message); this.status = status; this.code = code; } }
  const questionModule = {
    officialExamSql: "OFFICIAL_CONTRACT",
    async loadPublicQuestions(_db, filters) {
      catalogReads += 1;
      assert.equal(filters.examId, undefined);
      assert.equal(filters.officialOnly, false);
      assert.equal(filters.includeAll, undefined);
      assert.equal(filters.listingCache, undefined);
      return { questions: pool, total: pool.length };
    },
    async attachOptions(_db, rows) { return rows.map(row => originalById.get(row.id)); },
  };
  const mocks = {
    "@/lib/db": { withTransaction: fn => fn(db) },
    "@/lib/server/study-api": { ...api, getAuthorizedAdmin: async () => ({ db, userId: currentOwner }) },
    "@/lib/server/attempt-service": { AttemptError },
    "@/lib/server/internal-questions": questionModule,
    "@/lib/server/exam-blueprint": { EXAM_BLUEPRINT: { total: 70, timeLimitSeconds: 18000 } },
  };
  const create = load("../app/api/attempts/route.ts", mocks), active = load("../app/api/attempts/[id]/route.ts", mocks);
  const start = async (total, seed) => {
    const response = await create.POST({ json: async () => ({ mode: "practice", total, random_seed: seed }) });
    assert.equal(response.status, 201);
    const body = await response.json();
    assert.equal(body.attempt.time_limit_seconds, 0);
    assert.equal(body.attempt.deadline_at, null);
    const list = items.get(body.attempt.id);
    assert.equal(list.length, total);
    assert.equal(new Set(list.map(item => item.question_id)).size, total);
    return body.attempt.id;
  };
  for (const total of [10, 20, 30, 50]) await start(total, `size-${total}`);
  const id = await start(50, "fixed-seed"), same = await start(50, "fixed-seed"), different = await start(50, "other-seed");
  const ids = attempt => items.get(attempt).map(item => item.question_id);
  assert.deepEqual(ids(id), ids(same));
  assert.notDeepEqual(ids(id), ids(different));
  assert.equal(new Set(items.get(id).map(item => item.exam_books.source_type)).size, 2);
  assert.equal(attempts.get(id).random_seed, "fixed-seed");
  pool = [];
  const readsBeforeResume = catalogReads;
  const response = await active.GET({}, { params: Promise.resolve({ id }) });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).items.map(item => item.question_id), ids(id));
  assert.equal(catalogReads, readsBeforeResume);
  currentOwner = randomUUID();
  assert.equal((await active.GET({}, { params: Promise.resolve({ id }) })).status, 404);
});
