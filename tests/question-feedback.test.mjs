import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
function loadTs(file, mocks) {
  const source = readFileSync(new URL(file, import.meta.url), "utf8");
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", output)(id => mocks[id] ?? require(id), loaded, loaded.exports);
  return loaded.exports;
}
class AiError extends Error {}
const support = loadTs("../lib/server/learning-support.ts", { "@/lib/server/ai-provider": { AiError } });
const question = { id: "question", question_number: 1, stem: "Qual é o resultado de 2 + 2?", question_options: [{ option_letter: "A", option_text: "3" }, { option_letter: "B", option_text: "4" }], exam_books: { year: 2021, exam_name: "Prova", source_type: "prova", booklet_version: 1 }, source_pages: [] };
const explanation = "A soma de dois com dois é quatro, portanto a alternativa B está correta.";

function harness(options = {}) {
  const state = { cache: options.cache ? { ...options.cache } : null, reads: 0, generations: 0, charges: 0, commits: 0, rollbacks: 0, releases: 0, retrievals: 0 };
  const connection = {
    async beginTransaction() {},
    async commit() { state.commits++; },
    async rollback() { state.rollbacks++; },
    release() { state.releases++; },
    async query(sql, values) {
      if (sql.startsWith("SELECT id FROM profiles")) { assert.match(sql, /FOR UPDATE/); assert.deepEqual(values, ["owner"]); return [[{ id: "owner" }]]; }
      if (sql.startsWith("SELECT COUNT(*)")) { assert.match(sql, /feature='question_feedback'/); assert.match(sql, /UTC_TIMESTAMP\(3\)/); return [[{ total: options.usage ?? 0 }]]; }
      if (sql.startsWith("INSERT INTO ai_usage_events")) { assert.match(sql, /created_at/); assert.match(sql, /UTC_TIMESTAMP\(3\)/); state.charges++; return [{ affectedRows: 1 }]; }
      assert.fail(`Unexpected transaction query: ${sql}`);
    },
  };
  const db = {
    async getConnection() { return connection; },
    async query(sql, values) {
      if (sql.includes("FROM attempt_answers aa")) {
        assert.match(sql, /a\.user_id=\?/); assert.match(sql, /aa\.confirmed_at IS NOT NULL/); assert.match(sql, /JOIN attempt_items/);
        assert.deepEqual(values, ["attempt", options.caller ?? "owner", "question"]);
        return [[...(options.confirmed === false || values[1] !== "owner" ? [] : [{ correct_letter: "B" }])]];
      }
      if (sql.includes("FROM answer_keys ak")) {
        assert.match(sql, /VALID_KEY_CONTRACT/); assert.deepEqual(values, ["question"]);
        return [options.keyMissing ? [] : [{ correct_letter: options.currentKey ?? "B" }]];
      }
      if (sql.startsWith("SELECT explanation,status")) {
        state.reads++; assert.match(sql, /UTC_TIMESTAMP\(3\).*75 SECOND/);
        return [state.cache ? [{ ...state.cache }] : []];
      }
      if (sql.startsWith("INSERT IGNORE INTO question_feedback_explanations")) {
        if (state.cache) return [{ affectedRows: 0 }];
        state.cache = { status: "pending", explanation: null, lease_token: values[2], lease_active: 1 };
        return [{ affectedRows: 1 }];
      }
      if (sql.startsWith("UPDATE question_feedback_explanations SET status='pending'")) {
        assert.match(sql, /status='failed'.*status='pending'.*75 SECOND/);
        if (!state.cache || !(state.cache.status === "failed" || (state.cache.status === "pending" && !state.cache.lease_active))) return [{ affectedRows: 0 }];
        state.cache = { ...state.cache, status: "pending", lease_token: values[0], lease_active: 1 };
        return [{ affectedRows: 1 }];
      }
      if (sql.startsWith("SELECT evidence_json")) return [[]];
      if (sql.startsWith("UPDATE question_feedback_explanations SET explanation=")) {
        const owned = !sql.includes("AND lease_token=?") || state.cache?.lease_token === values.at(-1);
        if (!owned) return [{ affectedRows: 0 }];
        state.cache = { ...state.cache, status: "ready", explanation: values[0], lease_token: null };
        return [{ affectedRows: 1 }];
      }
      if (sql.startsWith("UPDATE question_feedback_explanations SET status='failed'")) {
        const owned = !sql.includes("AND lease_token=?") || state.cache?.lease_token === values.at(-1);
        if (!owned) return [{ affectedRows: 0 }];
        state.cache = { ...state.cache, status: "failed", lease_token: null };
        return [{ affectedRows: 1 }];
      }
      assert.fail(`Unexpected query: ${sql}`);
    },
  };
  const service = loadTs("../lib/server/question-feedback.ts", {
    "@/lib/server/learning-support": support,
    "@/lib/server/internal-questions": { validAnswerKeySql: "VALID_KEY_CONTRACT", loadPublicQuestions: async (_db, input) => { assert.deepEqual(input, { questionId: "question", limit: 1 }); return { questions: options.questionMissing ? [] : [question] }; } },
    "@/lib/server/study-retrieval": { retrieveSources: async () => { state.retrievals++; return [{ title: "Apostila", page: 3, excerpt: "Dois mais dois são quatro." }]; } },
    "@/lib/server/private-material": { materialResponse: async () => assert.fail("No figures in this fixture") },
    "@/lib/server/ai-provider": { generateStructured: async input => {
      state.generations++;
      const payload = JSON.parse(input.input); assert.equal(payload.correct_letter, "B"); assert.ok(!("selected_letter" in payload));
      if (options.generate) return options.generate(input, state);
      return { result: input.validate({ correct_letter: "B", explanation, supported: true }), model: "test-model" };
    } },
  });
  return { state, run: retry => service.questionExplanation(db, options.caller ?? "owner", "attempt", "question", retry), connection };
}

test("explanations require an owned confirmed answer before reading cache or calling AI", async () => {
  for (const options of [{ confirmed: false }, { caller: "intruder" }]) {
    const fixture = harness(options);
    await assert.rejects(fixture.run(), { code: "answer_not_confirmed", status: 409 });
    assert.equal(fixture.state.reads, 0); assert.equal(fixture.state.generations, 0); assert.equal(fixture.state.charges, 0);
  }
});

test("changed, missing or ineligible keys cannot reuse a cached explanation", async () => {
  for (const options of [{ currentKey: "A" }, { keyMissing: true }, { questionMissing: true }]) {
    const fixture = harness({ ...options, cache: { status: "ready", explanation: "Stale answer" } });
    await assert.rejects(fixture.run(), { code: options.questionMissing ? "question_unavailable" : "answer_key_changed", status: 409 });
    assert.equal(fixture.state.reads, 0); assert.equal(fixture.state.generations, 0);
  }
});

test("ready cache, active lease and failed generation avoid extra AI charges", async () => {
  for (const [cache, expected] of [[{ status: "ready", explanation }, { status: "ready", explanation }], [{ status: "pending", lease_active: 1 }, { status: "pending", explanation: null }], [{ status: "failed" }, { status: "unavailable", explanation: null }]]) {
    const fixture = harness({ cache });
    assert.deepEqual(await fixture.run(), expected);
    assert.equal(fixture.state.charges, 0); assert.equal(fixture.state.generations, 0); assert.equal(fixture.state.retrievals, 0);
  }
});

test("concurrent misses share one claim and charge once", async () => {
  let finish, started;
  const wait = new Promise(resolve => { finish = resolve; });
  const generating = new Promise(resolve => { started = resolve; });
  const fixture = harness({ generate: async input => { started(); await wait; return { result: input.validate({ correct_letter: "B", explanation, supported: true }), model: "test-model" }; } });
  const first = fixture.run(), second = fixture.run();
  await generating;
  assert.equal(fixture.state.charges, 1); assert.equal(fixture.state.generations, 1);
  finish();
  const results = await Promise.all([first, second]);
  assert.deepEqual(results.map(result => result.status).sort(), ["pending", "ready"]);
  assert.equal(fixture.state.cache.explanation, explanation);
});

test("explicit retry and expired pending lease can recover, while preserving UTC usage", async () => {
  for (const cache of [{ status: "failed" }, { status: "pending", lease_active: 0, lease_token: "expired" }]) {
    const fixture = harness({ cache });
    assert.deepEqual(await fixture.run(true), { status: "ready", explanation });
    assert.equal(fixture.state.charges, 1); assert.equal(fixture.state.commits, 1); assert.equal(fixture.state.releases, 1);
    assert.equal(fixture.state.cache.lease_token, null);
  }
});

test("late completion cannot overwrite a newer result or pending claim after losing its lease", async () => {
  for (const status of ["ready", "failed", "pending"]) {
    const replacement = { status, explanation: status === "ready" ? "Newer verified explanation" : null, lease_token: status === "pending" ? "newer-lease" : null };
    const fixture = harness({ generate: async (input, state) => {
      state.cache = { ...replacement };
      return { result: input.validate({ correct_letter: "B", explanation, supported: true }), model: "test-model" };
    } });
    assert.deepEqual(await fixture.run(), { status: "pending", explanation: null });
    assert.deepEqual(fixture.state.cache, replacement);
  }
});

test("late failure cannot alter another lease's result or pending claim", async () => {
  for (const status of ["ready", "failed", "pending"]) {
    const replacement = { status, explanation: status === "ready" ? "Newer verified explanation" : null, lease_token: status === "pending" ? "newer-lease" : null, lease_active: 1 };
    const fixture = harness({ generate: async (_input, state) => {
      state.cache = { ...replacement };
      throw new Error("late provider failure");
    } });
    await assert.rejects(fixture.run(), /late provider failure/);
    assert.deepEqual(fixture.state.cache, replacement);
    assert.deepEqual(await fixture.run(), { status: status === "failed" ? "unavailable" : status, explanation: replacement.explanation });
  }
});

test("question feedback budget blocks before generation and releases the claim for later retry", async () => {
  const fixture = harness({ usage: 120 });
  await assert.rejects(fixture.run(), { code: "feedback_limit", status: 429 });
  assert.equal(fixture.state.charges, 0); assert.equal(fixture.state.generations, 0);
  assert.equal(fixture.state.rollbacks, 1); assert.equal(fixture.state.releases, 1);
  assert.equal(fixture.state.cache.status, "failed"); assert.equal(fixture.state.cache.lease_token, null);
});

test("invalid model key is rejected; unsupported justifications are explicitly marked", async () => {
  const invalid = harness({ generate: async input => ({ result: input.validate({ correct_letter: "A", explanation, supported: true }), model: "test-model" }) });
  await assert.rejects(invalid.run());
  assert.equal(invalid.state.cache.status, "failed");
  const unsupported = harness({ generate: async input => ({ result: input.validate({ correct_letter: "B", explanation: "O trecho disponível não contém os dados necessários para refazer o cálculo.", supported: false }), model: "test-model" }) });
  assert.match((await unsupported.run()).explanation, /^A justificativa precisa de conferência:/);
});

test("tutor budget excludes question feedback events and saves its own usage in UTC", async () => {
  let committed = false, released = false, inserted = false;
  const connection = { beginTransaction: async () => {}, commit: async () => { committed = true; }, rollback: async () => assert.fail("Unexpected rollback"), release() { released = true; }, async query(sql, values) {
    if (sql.startsWith("SELECT id")) return [[{ id: "owner" }]];
    if (sql.startsWith("SELECT COUNT(*)")) { assert.match(sql, /feature <> 'question_feedback'/); return [[{ total: 0 }]]; }
    assert.match(sql, /INSERT INTO ai_usage_events/); assert.match(sql, /created_at.*UTC_TIMESTAMP\(3\)/); assert.equal(values[1], "owner"); assert.equal(values[2], "tutor"); inserted = true;
    return [{ affectedRows: 1 }];
  } };
  await support.reserveAiUsage({ getConnection: async () => connection }, "owner", "tutor");
  assert.equal(committed && released && inserted, true);
});
