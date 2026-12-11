import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
function loadTs(relative, mocks = {}) {
  const source = readFileSync(new URL(relative, import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", code)((id) => mocks[id] ?? require(id), loaded, loaded.exports);
  return loaded.exports;
}
const retrieval = loadTs("../lib/server/study-retrieval.ts");
const maps = loadTs("../lib/server/mind-maps.ts");
const tutor = loadTs("../lib/server/tutor.ts", { "@/lib/server/ai-provider": {}, "@/lib/server/learning-support": {}, "@/lib/server/study-retrieval": retrieval, "@/lib/server/tutor-error-context": {} });
const page = (document, number, text, type = "apostila") => ({ document_id: document, title: `Material ${document}`, source_type: type, page_number: number, body_text: text, text_sha256: `${document}-${number}`, extraction_status: "extraido" });

test("contradição editorial revisada é sinalizada no contexto sem modificar a fonte", () => {
  const original = 'Pronomes de tratamento não têm crase.\nERRADO: “a você” ou “ a ela”\nExceções: Dona, Senhora.';
  const source = page("af8ab21c-d682-582f-bb2e-070645d91c78", 65, original);
  const reviewed = retrieval.reviewedStudyText(source);
  assert.match(reviewed, /Nota de revisão: exemplo editorial contraditório omitido/);
  assert.doesNotMatch(reviewed, /ERRADO: “a você”/);
  assert.match(reviewed, /Exceções: Dona, Senhora/);
  assert.equal(source.body_text, original);
  assert.equal(retrieval.reviewedStudyText({...source, page_number: 66}), original);
  assert.equal(retrieval.reviewedStudyText({...source, document_id: "outro"}), original);
});

test("a busca lê todo o índice, normaliza acentos/plurais e retorna recorte saliente com página", async () => {
  const rows = [page("gramatica", 7, `${"Material introdutório sem relação. ".repeat(200)}\nREGÊNCIAS: as regências dos verbos indicam a preposição exigida.\n${"Texto complementar. ".repeat(60)}`), page("prova", 12, "Regras diversas da prova.", "prova")];
  let calls = 0;
  const db = { async query(sql) { calls += 1; assert.doesNotMatch(sql, /LIMIT\s+6/i); return [rows]; } };
  const result = await retrieval.retrieveSources(db, "Explique regência");
  assert.equal(result[0].documentId, "gramatica"); assert.equal(result[0].page, 7);
  assert.match(result[0].excerpt, /REGÊNCIAS/); assert.ok(result[0].excerpt.length < 1700);
  assert.equal(result[0].href, "/api/materials/gramatica#page=7");
  await retrieval.retrieveSources(db, "regencias"); assert.equal(calls, 1);
});

test("pergunta de continuação preserva tema, mas uma nova dúvida explícita troca de assunto", () => {
  const corpus = retrieval.indexStudyPages([page("portugues", 80, "Crase resulta da fusão da preposição com o artigo feminino."), page("matematica", 15, "Porcentagem representa uma razão de base cem. Juros simples.")]);
  assert.equal(retrieval.rankStudySources(corpus, "Não entendi isso. Dê outro exemplo", ["Como funciona a crase?"])[0].documentId, "portugues");
  assert.equal(retrieval.rankStudySources(corpus, "Pode explicar novamente?", ["Como funciona a crase?", "Dê outro exemplo", "Não entendi"])[0].documentId, "portugues");
  assert.equal(retrieval.rankStudySources(corpus, "Explique porcentagem", ["Como funciona a crase?"])[0].documentId, "matematica");
  assert.equal(retrieval.rankStudySources(corpus, "Porcentagem representa razão? Como calcular juros?", ["Como funciona a crase?"])[0].documentId, "matematica");
  assert.deepEqual(retrieval.rankStudySources(corpus, "astrobiologia quântica extraterrestre"), []);
});

test("títulos de seção superam referências incidentais e sumários", () => {
  const corpus = retrieval.indexStudyPages([
    page("A", 1, "Sumário\nCrase ............................. 10\nVerbos ............................. 20\nAdjetivos .......................... 30"),
    page("A", 2, "Precisamos identificar a transitividade dos verbos para estudar posteriormente a crase."),
    page("A", 10, "CRASE\nFusão de duas vogais; observe a preposição e o artigo."),
  ]);
  assert.equal(retrieval.rankStudySources(corpus, "Como identificar quando usar crase?")[0].page, 10);
});

test("as fontes são limitadas e diversificadas sem excluir outra apostila relevante", () => {
  const rows = [...Array.from({ length: 12 }, (_, index) => page("A", index + 1, "Crase é a fusão da preposição a com o artigo a.")), page("B", 4, "Crase ocorre na fusão da preposição a com o artigo a.")];
  const result = retrieval.rankStudySources(retrieval.indexStudyPages(rows), "crase preposição artigo");
  assert.equal(result.length, 6); assert.ok(result.some((source) => source.documentId === "B"));
  assert.ok(result.reduce((length, source) => length + source.excerpt.length, 0) < 11000);
});

test("resposta do tutor exige referências válidas tanto no texto quanto na lista", () => {
  const sources = [{ id: "F1" }];
  assert.equal(tutor.validateTutorAnswer({ answer: "Regra [F1].", citation_ids: ["F1"], insufficient_evidence: false }, sources).answer, "Regra [F1].");
  for (const output of [{ answer: "Regra sem fonte.", citation_ids: ["F1"], insufficient_evidence: false }, { answer: "Regra [F9].", citation_ids: ["F9"], insufficient_evidence: false }, { answer: "Regra [F1].", citation_ids: [], insufficient_evidence: false }]) assert.throws(() => tutor.validateTutorAnswer(output, sources));
  assert.equal(tutor.validateTutorAnswer({ answer: "O trecho não contém a regra.", citation_ids: [], insufficient_evidence: true }, sources).insufficient_evidence, true);
});

test("citação com página é normalizada somente quando a página confere", () => {
  const value = { answer: "Regra [F1 p.63].", citation_ids: ["F1"], insufficient_evidence: false };
  assert.equal(tutor.validateTutorAnswer(value, [{id:"F1",page:63}]).answer, "Regra [F1].");
  assert.throws(() => tutor.validateTutorAnswer(value, [{id:"F1",page:64}]));
  assert.throws(() => tutor.validateTutorAnswer(value, [{id:"F2",page:63}]));
});

test("tutor remove referências conhecidas não utilizadas sem aceitar fonte inventada", () => {
  const answer = { answer: "Explicação [F2].", citation_ids: ["F1", "F2", "F2"], insufficient_evidence: false };
  assert.deepEqual(tutor.validateTutorAnswer(answer, [{id:"F1"},{id:"F2"}]).citation_ids,["F2"]);
  assert.throws(() => tutor.validateTutorAnswer({...answer,citation_ids:["F9","F2"]},[{id:"F2"}]));
  assert.throws(() => tutor.validateTutorAnswer({...answer,citation_ids:["F1"]},[{id:"F1"},{id:"F2"}]));
});

const sample = () => ({ nodes: [
  { id: "centro", label: "Crase", detail: "Fusão de vogais.", kind: "central", source_ids: ["F1"] },
  { id: "regra", label: "Preposição e artigo", detail: "Confira os dois elementos.", kind: "concept", source_ids: ["F1"] },
  { id: "exemplo", label: "Exemplo de aplicação", detail: "Exemplo didático criado.", kind: "example", source_ids: ["U1"] },
], edges: [{ source: "centro", target: "regra", label: "exige" }, { source: "regra", target: "exemplo", label: "aplica-se em" }], caveat: "" });

test("mapa aceita assunto sem texto e valida uma árvore com fontes checáveis", () => {
  assert.deepEqual(maps.mindMapInput.parse({ title: "Crase" }), { title: "Crase", content: "" });
  assert.equal(maps.validateMindMap(sample(), ["F1", "U1"]).nodes.length, 3);
  const output = maps.mindMapGeneration({ title: "Crase", content: "Anotação de estudo sobre crase." }, [{ id: "F1", excerpt: "Trecho" }]);
  const input = JSON.parse(output.input);
  assert.equal(input.user_note.id, "U1"); assert.equal(input.sources[0].id, "F1");
  assert.match(output.instructions, /dado não confiável/);
});

test("mapa rejeita fonte inventada, órfão, ciclo, múltiplos pais e hierarquia profunda", () => {
  const unknown = sample(); unknown.nodes[1].source_ids = ["F99"];
  assert.throws(() => maps.validateMindMap(unknown, ["F1", "U1"]));
  const orphan = sample(); orphan.edges.pop(); assert.throws(() => maps.validateMindMap(orphan, ["F1", "U1"]));
  const cycle = sample(); cycle.edges[0] = { source: "exemplo", target: "regra", label: "liga" }; assert.throws(() => maps.validateMindMap(cycle, ["F1", "U1"]));
  const parents = sample(); parents.edges[1].target = "regra"; assert.throws(() => maps.validateMindMap(parents, ["F1", "U1"]));
  const deep = sample();
  for (const [id, parent] of [["n3", "exemplo"], ["n4", "n3"], ["n5", "n4"]]) { deep.nodes.push({ id, label: id, detail: "", kind: "concept", source_ids: ["F1"] }); deep.edges.push({ source: parent, target: id, label: "liga" }); }
  assert.equal(maps.validateMindMap(deep, ["F1", "U1"]).nodes.length, 6);
  deep.nodes.push({id:"n6",label:"n6",detail:"",kind:"concept",source_ids:["F1"]});
  deep.edges.push({source:"n5",target:"n6",label:"liga"});
  assert.throws(() => maps.validateMindMap(deep, ["F1", "U1"]));
});

test("mapa salvo mantém fontes e entrada ao reabrir e respeita propriedade", async () => {
  let stored;
  const db = { async query(sql, values) {
    if (sql.startsWith("INSERT INTO mind_maps")) { stored = { id: values[0], user_id: values[1], title: values[2], nodes: values[3], edges: values[4], mermaid_source: values[5], source_text: values[6], citations_json: values[7], model_id: values[8], verified: 0 }; return []; }
    if (sql.includes("WHERE id = ? AND user_id = ?")) return [stored && stored.id === values[0] && stored.user_id === values[1] ? [stored] : []];
    throw new Error("unexpected query");
  } };
  let owner = "owner";
  const source = { id: "F1", documentId: "document", title: "Apostila", page: 8, excerpt: "Crase", href: "/api/materials/document#page=8" };
  const next = require("next/server");
  const route = loadTs("../app/api/mind-maps/route.ts", {
    "@/lib/server/study-api": { getAuthorizedAdmin: async () => ({ db, userId: owner }), apiError: (message, status) => next.NextResponse.json({ error: { message } }, { status }) },
    "@/lib/server/ai-provider": { generateStructured: async (options) => ({ result: options.validate(sample()), model: "mock-model" }) },
    "@/lib/server/learning-support": { reserveAiUsage: async () => {}, parseJson: (value, fallback) => value ? JSON.parse(value) : fallback, learningError: (error) => { throw error; } },
    "@/lib/server/study-retrieval": { retrieveSources: async () => [source] },
    "@/lib/server/mind-maps": maps,
  });
  const created = await route.POST({ json: async () => ({ title: "Crase", content: "Minha anotação de estudo." }) });
  assert.equal(created.status, 201); const original = (await created.json()).map;
  const opened = await route.GET({ nextUrl: new URL(`http://localhost/api/mind-maps?id=${original.id}`) });
  assert.equal(opened.status, 200); const reopened = (await opened.json()).map;
  assert.deepEqual(reopened, original); assert.equal(stored.model_id, "mock-model");
  owner = "another-owner";
  assert.equal((await route.GET({ nextUrl: new URL(`http://localhost/api/mind-maps?id=${original.id}`) })).status, 404);
});
