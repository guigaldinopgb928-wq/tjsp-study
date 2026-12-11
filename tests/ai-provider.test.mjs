import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import ts from "typescript";

// Compile the same production module, replacing only its HTTP transport.
const source = await readFile(new URL("../lib/server/ai-provider.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
const reservations = [];
const module = { exports: {} };
class AiBudgetError extends Error { constructor(code, message, status=429) { super(message); this.code=code; this.status=status; } }
let budgetFailure = false;
new Function("require", "module", "exports", compiled)(name => { assert.equal(name, "@/lib/server/ai-budget"); return { AiBudgetError, budgetModel: value => value, estimateAiReservation: () => 123, reserveAiBudget: async (...args) => { if (budgetFailure) throw new AiBudgetError("ai_budget_exhausted", "Limite atingido"); reservations.push(args); } }; }, module, module.exports);
const { generateStructured } = module.exports;
const options = { name: "test", schema: { type: "object" }, instructions: "Test", input: "Test", validate(value) { assert.equal(typeof value.answer, "string"); return value; } };
function payload(text, status = "completed") { return new globalThis.Response(JSON.stringify({ status, output: [{ type: "message", content: [{ type: "output_text", text }] }] }), { status: 200 }); }

test("AI provider uses structured output, private response storage and server model", async () => {
  const previousKey = process.env.OPENAI_API_KEY; const previousModel = process.env.OPENAI_MODEL;
  process.env.OPENAI_API_KEY = "test-only-key"; process.env.OPENAI_MODEL = "test-only-model";
  try {
    let calls = 0;
    const output = await generateStructured(options, async (url, request) => {
      calls += 1;
      assert.equal(url, "https://api.openai.com/v1/responses");
      const body = JSON.parse(request.body);
      assert.equal(body.store, false); assert.equal(body.model, "test-only-model");
      assert.equal(body.text.format.type, "json_schema"); assert.equal(body.text.format.strict, true);
      assert.ok(request.signal); return payload('{"answer":"valid"}');
    });
    assert.equal(calls, 1); assert.deepEqual(output.result, { answer: "valid" });
  } finally { restore(previousKey, previousModel); }
});

test("AI provider refuses unconfigured generation without touching transport", async () => {
  const previousKey = process.env.OPENAI_API_KEY; const previousModel = process.env.OPENAI_MODEL;
  delete process.env.OPENAI_API_KEY; delete process.env.OPENAI_MODEL;
  try { await assert.rejects(generateStructured(options, async () => assert.fail("transport must not run")), { code: "ai_not_configured", status: 503 }); }
  finally { restore(previousKey, previousModel); }
});

test("AI provider rejects incomplete, malformed and schema-invalid replies", async () => {
  const previousKey = process.env.OPENAI_API_KEY; const previousModel = process.env.OPENAI_MODEL;
  process.env.OPENAI_API_KEY = "test-only-key"; process.env.OPENAI_MODEL = "test-only-model";
  try {
    await assert.rejects(generateStructured(options, async () => payload('{"answer":"cut off"}', "incomplete")), { code: "incomplete_ai_response" });
    await assert.rejects(generateStructured(options, async () => payload("not json")), { code: "invalid_ai_output" });
    await assert.rejects(generateStructured(options, async () => payload('{"answer":42}')), { code: "invalid_ai_output" });
    await assert.rejects(generateStructured(options, async () => payload("")), { code: "invalid_ai_response" });
  } finally { restore(previousKey, previousModel); }
});

test("AI provider bounds time and sanitizes provider/network failures", async () => {
  const previousKey = process.env.OPENAI_API_KEY; const previousModel = process.env.OPENAI_MODEL;
  process.env.OPENAI_API_KEY = "test-only-key"; process.env.OPENAI_MODEL = "test-only-model";
  try {
    await assert.rejects(generateStructured({ ...options, timeoutMs: 5 }, async (_url, request) => new Promise((_resolve, reject) => request.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }))), { code: "ai_timeout", status: 504 });
    await assert.rejects(generateStructured(options, async () => new globalThis.Response("private provider details", { status: 429 })), (error) => error.code === "ai_rate_limited" && !error.message.includes("private provider"));
    await assert.rejects(generateStructured(options, async () => { throw new Error("private transport details"); }), (error) => error.code === "ai_unavailable" && !error.message.includes("private transport"));
  } finally { restore(previousKey, previousModel); }
});

function restore(key, model) {
  if (key === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = key;
  if (model === undefined) delete process.env.OPENAI_MODEL; else process.env.OPENAI_MODEL = model;
}

test("figuras privadas são enviadas como imagens somente quando fornecidas e sem URLs externas", async () => {
  const previousKey=process.env.OPENAI_API_KEY,previousModel=process.env.OPENAI_MODEL;
  process.env.OPENAI_API_KEY="test-only-key";process.env.OPENAI_MODEL="test-only-model";
  try {
    const image="data:image/png;base64,aW1hZ2U=";
    await generateStructured({...options,images:[image]},async(_url,request)=>{
      const body=JSON.parse(request.body);assert.equal(body.store,false);
      assert.equal(body.input[0].content[0].text,options.input);
      assert.deepEqual(body.input[0].content[1],{type:"input_image",image_url:image,detail:"auto"});
      return payload('{"answer":"valid"}');
    });
    await assert.rejects(generateStructured({...options,images:["https://unexpected.example/private"]},async()=>assert.fail("network must not run")),{code:"invalid_ai_image"});
  } finally {restore(previousKey,previousModel);}
});


test("AI provider repairs validation once without accepting invalid evidence or retrying forever", async () => {
  const previousKey = process.env.OPENAI_API_KEY; const previousModel = process.env.OPENAI_MODEL;
  process.env.OPENAI_API_KEY = "test-only-key"; process.env.OPENAI_MODEL = "test-only-model";
  try {
    let calls = 0;
    const beforeReservations = reservations.length;
    const output = await generateStructured(options, async (_url, request) => {
      calls++;
      const body = JSON.parse(request.body);
      if (calls === 1) return payload('{"answer":42}');
      assert.match(body.instructions, /tentativa anterior falhou/);
      assert.equal(body.input, options.input); assert.equal(body.store, false);
      return payload('{"answer":"valid after repair"}');
    });
    assert.equal(calls, 2); assert.equal(reservations.length-beforeReservations,2); assert.equal(output.result.answer, "valid after repair");
    calls = 0;
    await assert.rejects(generateStructured(options, async () => { calls++; return payload('{"answer":42}'); }), {code:"invalid_ai_output"});
    assert.equal(calls, 2);
  } finally { restore(previousKey, previousModel); }
});

test("budget rejection blocks paid transport and preserves its actionable error", async () => {
 const key=process.env.OPENAI_API_KEY,model=process.env.OPENAI_MODEL;
 process.env.OPENAI_API_KEY="test-only-key";process.env.OPENAI_MODEL="test-only-model";budgetFailure=true;
 try{await assert.rejects(generateStructured(options,async()=>assert.fail("transport forbidden")),{code:"ai_budget_exhausted",status:429});}
 finally{budgetFailure=false;restore(key,model);}
});
