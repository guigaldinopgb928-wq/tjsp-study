import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
const require = createRequire(import.meta.url);
function loadTs(path, mocks = {}) {
  const code = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", code)((name) => mocks[name] ?? require(name), loaded, loaded.exports);
  return loaded.exports;
}
const questionsModule = loadTs("../lib/server/internal-questions.ts");
const service = loadTs("../lib/server/attempt-service.ts", { "./internal-questions": questionsModule });
const studyApi = loadTs("../lib/server/study-api.ts", { "@/lib/auth": {}, "@/lib/db": {} });
const classificationModule = loadTs("../lib/server/question-classifications.ts");
const blueprint = loadTs("../lib/server/exam-blueprint.ts", { "./question-classifications": classificationModule, "./study-api": studyApi, "./attempt-service": service });
const feedback = loadTs("../lib/server/essay-feedback.ts");

function corpus() {
  const questions = [], classifications = [];
  for (const quota of blueprint.EXAM_BLUEPRINT.quotas) for (const slug of quota.slugs) for (let i = 0; i < 45; i++) {
    const id = `${slug}:${i}`;
    questions.push({ id, stem: "Questão original", question_number: i + 1 });
    classifications.push({ question_id: id, discipline_id: slug, discipline: slug, slug });
  }
  return { questions, classifications };
}
test("simulado segue as quotas do edital, agrupa disciplinas e congela ordem reproduzível sem repetições", () => {
  const { questions, classifications } = corpus();
  const selected = blueprint.selectExamQuestions(questions, classifications, "seed-a");
  assert.equal(selected.length, 70); assert.equal(new Set(selected.map((q) => q.id)).size, 70);
  let position = 0;
  for (const quota of blueprint.EXAM_BLUEPRINT.quotas) {
    const block = selected.slice(position, position + quota.count);
    assert.ok(block.every((item) => quota.slugs.includes(item.discipline_id)));
    const indices = block.map((item) => quota.slugs.indexOf(item.discipline_id));
    assert.deepEqual(indices, [...indices].sort((a, b) => a - b));
    position += quota.count;
  }
  assert.deepEqual(selected, blueprint.selectExamQuestions(questions, classifications, "seed-a"));
  assert.notDeepEqual(selected.map((q) => q.id), blueprint.selectExamQuestions(questions, classifications, "seed-b").map((q) => q.id));
  assert.ok(selected.some((q, index) => index > 0 && q.discipline_id === selected[index - 1].discipline_id && q.question_number < selected[index - 1].question_number));
  assert.throws(() => blueprint.selectExamQuestions(questions, classifications.filter((c) => c.slug !== "portugues"), "seed-a"), /Língua Portuguesa/);
});

test("backend impõe cinco horas ao simulado, rejeita personalização e preserva histórico inteiro de 100 questões", async () => {
  const { questions, classifications } = corpus();
  const writes = [];
  const connection = { query: async (sql, params) => {
    if (sql.includes("SELECT e.question_count")) return [[{ question_count: 100 }]];
    if (sql.startsWith("SELECT c.question_id")) return [classifications];
    writes.push({ sql, params }); return [{ affectedRows: 1 }];
  } };
  const route = loadTs("../app/api/attempts/route.ts", {
    "@/lib/db": { withTransaction: async (callback) => callback(connection) },
    "@/lib/server/study-api": { ...studyApi, getAuthorizedAdmin: async () => ({ userId: "owner", db: connection }) },
    "@/lib/server/attempt-service": service, "@/lib/server/exam-blueprint": blueprint,
    "@/lib/server/internal-questions": { ...questionsModule, loadPublicQuestions: async (_db, filters) => ({ questions: filters.examId ? questions.slice(0, 100) : questions }) },
  });
  const create = (body) => route.POST({ json: async () => body });
  const response = await create({ mode: "mixed", total: 70, time_limit_seconds: 0 });
  assert.equal(response.status, 201);
  const data = await response.json();
  assert.equal(data.attempt.time_limit_seconds, 18000);
  assert.equal(new Date(data.attempt.deadline_at) - new Date(data.attempt.started_at), 18000000);
  assert.equal(writes.filter((row) => row.sql.startsWith("INSERT INTO attempt_items")).length, 70);
  assert.equal((await create({ mode: "mixed", total: 10 })).status, 422);
  const historical = await create({ mode: "historical", total: 100, exam_id: "10000000-0000-4000-a000-000000000000" });
  assert.equal(historical.status, 201); assert.equal((await historical.json()).attempt.question_count, 100);
});

test("o prazo autoritativo recusa resposta atrasada antes de gravar", async () => {
  let calls = 0;
  const db = { query: async () => { calls++; return [[{ status: "em_andamento", deadline_at: "2026-10-26T18:00:00Z" }]]; } };
  await assert.rejects(service.saveAnswer(db, "owner", "attempt", "question", "A", undefined, new Date("2026-10-26T18:00:00Z")), (error) => error.code === "attempt_expired");
  assert.equal(calls, 1);
});

const essay = "  A educação amplia oportunidades.\n\nO acesso, porém, permanece desigual.\nAssim, políticas públicas devem reduzir barreiras.";
const criteria = [{ id: "tema", label: "Tema", description: "Atendimento ao tema", max_score: null }];
function validFeedback() { return {
  summary: "Estimativa pedagógica.", score_estimate: 28, criteria: [{ criterion_id: "tema", score: null, comment: "Tema desenvolvido." }],
  structure: [
    { section: "introducao", status: "adequado", quote: "A educação amplia oportunidades.", paragraph: 1, comment: "Apresenta a tese." },
    { section: "desenvolvimento", status: "revisar", quote: "O acesso, porém, permanece desigual.", paragraph: 2, comment: "Falta fundamentar a desigualdade." },
    { section: "conclusao", status: "adequado", quote: "Assim, políticas públicas devem reduzir barreiras.", paragraph: 3, comment: "Retoma o problema." },
    { section: "coerencia", status: "adequado", quote: "O acesso, porém, permanece desigual.", paragraph: 2, comment: "Conecta oportunidade e desigualdade." },
  ], annotations: [{ quote: "permanece desigual", paragraph: 2, category: "estrutura", comment: "A afirmação pede evidência.", suggestion: "Acrescente um exemplo específico." }],
  next_steps: ["Desenvolva o argumento."], limitations: ["Não é possível avaliar linhas manuscritas no texto digitado."],
}; }
test("feedback holístico não inventa pesos e retorna localização exata dos trechos", () => {
  const result = feedback.validateEssayFeedback(validFeedback(), essay, criteria, 40, "holistic");
  assert.equal(result.is_official, false); assert.equal(result.max_score, 40);
  const annotation = result.annotations[0];
  assert.equal(essay.slice(annotation.start_offset, annotation.end_offset), annotation.quote);
  assert.equal(result.structure[0].start_offset, 2);
});
test("trecho de desenvolvimento pode atravessar parágrafos sem perder a localização literal", () => {
  const value = validFeedback();
  value.structure[1].quote = "O acesso, porém, permanece desigual.\nAssim, políticas públicas devem reduzir barreiras.";
  const result = feedback.validateEssayFeedback(value, essay, criteria, 40, "holistic");
  const section = result.structure[1];
  assert.equal(essay.slice(section.start_offset, section.end_offset), section.quote);
  value.structure[1].paragraph = 1;
  assert.throws(() => feedback.validateEssayFeedback(value, essay, criteria, 40, "holistic"));
});
test("feedback rejeita nota fora da escala, peso inventado, trecho ou parágrafo falso e seção omitida", () => {
  for (const mutate of [
    (value) => { value.score_estimate = 41; }, (value) => { value.criteria[0].score = 10; },
    (value) => { value.annotations[0].quote = "trecho inexistente"; }, (value) => { value.annotations[0].paragraph = 1; },
    (value) => { value.structure[3].section = "conclusao"; },
  ]) { const value = validFeedback(); mutate(value); assert.throws(() => feedback.validateEssayFeedback(value, essay, criteria, 40, "holistic")); }
  const missing = validFeedback(); missing.structure[2] = { section: "conclusao", status: "ausente", quote: null, paragraph: null, comment: "Falta conclusão." };
  assert.equal(feedback.validateEssayFeedback(missing, essay, criteria, 40, "holistic").structure[2].quote, null);
});
