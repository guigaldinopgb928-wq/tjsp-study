import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function questionLoader() {
  const output = { exports: {} };
  const source = readFileSync(new URL("../lib/server/internal-questions.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("require", "module", "exports", code)(() => { throw Error("Unexpected dependency"); }, output, output.exports);
  return output.exports.loadPublicQuestions;
}

function database(id = "first") {
  const state = { available: true, fail: false, reads: 0 };
  const db = { async query(sql) {
    if (sql.includes("COUNT(*) OVER()")) {
      state.reads += 1;
      if (state.fail) throw Error("temporary database failure");
      return [state.available ? [{ id, exam_id: "exam", question_number: 1, stem: "Enunciado", source_type: "prova", image_required: 0, total_count: 1 }] : []];
    }
    if (sql.includes("FROM question_options")) return [[{ question_id: id, option_letter: "A", option_text: "Alternativa" }]];
    return [[]];
  } };
  return { db, state };
}

test("listagens simultâneas compartilham a consulta, mas filtros e bancos não compartilham resultados", async () => {
  const load = questionLoader(), first = database(), second = database("second");
  const filters = { limit: 20, listingCache: true };
  const [a, b] = await Promise.all([load(first.db, filters), load(first.db, filters)]);
  assert.equal(first.state.reads, 1);
  assert.deepEqual(a, b);
  assert.equal((await load(second.db, filters)).questions[0].id, "second");
  await load(first.db, { ...filters, search: "outro filtro" });
  assert.equal(first.state.reads, 2);
});

test("criação e correção consultam dados atuais mesmo quando existe uma listagem em cache", async () => {
  const load = questionLoader(), { db, state } = database();
  assert.equal((await load(db, { limit: 20, listingCache: true })).total, 1);
  state.available = false;
  assert.equal((await load(db, { limit: 20, questionId: "first" })).total, 0);
  assert.equal((await load(db, { limit: 20 })).total, 0);
  assert.equal(state.reads, 3);
});

test("cache de listagem expira e não conserva falha transitória", async () => {
  const load = questionLoader(), { db, state } = database();
  const originalNow = Date.now;
  let now = originalNow();
  Date.now = () => now;
  try {
    state.fail = true;
    await assert.rejects(load(db, { limit: 20, listingCache: true }), /temporary/);
    state.fail = false;
    assert.equal((await load(db, { limit: 20, listingCache: true })).total, 1);
    state.available = false;
    now += 30_001;
    assert.equal((await load(db, { limit: 20, listingCache: true })).total, 0);
    assert.equal(state.reads, 3);
  } finally { Date.now = originalNow; }
});

test("lista de revisão pessoal não usa o cache de catálogo", async () => {
  const load = questionLoader(), { db, state } = database();
  const filters = { limit: 20, listingCache: true, reviewUserId: "owner" };
  await load(db, filters);
  state.available = false;
  assert.equal((await load(db, filters)).total, 0);
  assert.equal(state.reads, 2);
});
