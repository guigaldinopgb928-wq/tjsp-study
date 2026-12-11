import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
function loadTs(path, mocks = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", code)(id => mocks[id] ?? require(id), loaded, loaded.exports);
  return loaded.exports;
}
const catalog = loadTs("../lib/lesson-catalog.ts");
const service = loadTs("../lib/server/lesson-catalog.ts", { "@/lib/lesson-catalog": catalog });

test('as 23 referências recebidas têm revisão e restrições preservadas', async()=>{
 const review=JSON.parse(readFileSync(new URL('../data/curation/received-lessons-review.json',import.meta.url),'utf8'));
 assert.equal(review.records.length,23);assert.equal(new Set(review.records.map(r=>r.original.url)).size,23);
 const counts={};for(const row of review.records){counts[row.status]=(counts[row.status]??0)+1;assert.ok(row.reviewNote);assert.ok(row.evidence.sourceUrl);}
 assert.deepEqual(counts,{verificado_link:11,verificado_playlist:1,verificado_canal:1,indisponivel:7,restrito:2,verificado_material:1});
 const rows=review.records.map((r,i)=>({id:String(i),title:r.title,professor:r.professor,url:r.url,verification_status:r.status,duration_seconds:r.durationSeconds}));
 const result=await service.loadLessonCatalog({query:async()=>[rows]});
 assert.equal(result.filter(r=>r.verified).length,11);
 assert.equal(result.filter(r=>r.url).length,14);
 for(const row of result.filter(r=>['members','private'].includes(r.reviewStatus)))assert.equal(row.url,null);
 assert.equal(catalog.safeLessonCollectionUrl('https://youtube.com/@NEAF?redirect=https://example.test','channel'),'https://www.youtube.com/@NEAF');
 assert.equal(catalog.safeLessonCollectionUrl('https://youtube.com.evil.test/@NEAF','channel'),null);
});

test("aulas só abrem vídeos HTTPS do YouTube e descartam parâmetros de redirecionamento", () => {
  for (const url of ["https://youtu.be/abcdefghijk", "https://www.youtube.com/watch?v=abcdefghijk&redirect=http://example.test", "https://youtube.com/live/abcdefghijk", "https://m.youtube.com/shorts/abcdefghijk"]) {
    assert.equal(catalog.safeLessonUrl(url), "https://www.youtube.com/watch?v=abcdefghijk");
  }
  for (const url of [null, "javascript:alert(1)", "http://youtu.be/abcdefghijk", "https://youtube.com.evil.test/watch?v=abcdefghijk", "https://youtube.com@evil.test/watch?v=abcdefghijk", "https://evil.test@youtube.com/watch?v=abcdefghijk", "https://youtube.com:8443/watch?v=abcdefghijk", "https://youtube.com/redirect?q=https://evil.test", "https://youtube.com/watch?v=too-short"]) {
    assert.equal(catalog.safeLessonUrl(url), null);
  }
});

test("catálogo preserva todos os registros pendentes e abre apenas links conferidos válidos", async () => {
  const rows = [
    { id: "1", title: "Português", professor: "NEAF Concursos", discipline_id: "portugues", discipline: "Língua Portuguesa", url: "https://youtu.be/abcdefghijk", verification_status: "verificado_link" },
    { id: "2", title: "Registro original", professor: "Recebido", discipline_id: null, discipline: null, url: "https://youtu.be/abcdefghijk", verification_status: "nao_verificado" },
    { id: "3", title: "Link inválido", professor: "Canal", discipline_id: null, discipline: null, url: "https://example.test", verification_status: "verificado_link" },
  ];
  const lessons = await service.loadLessonCatalog({ query: async () => [rows] });
  assert.equal(lessons.length, 3);
  assert.equal(lessons[0].verified, true);
  assert.equal(lessons[1].verified, false); assert.equal(lessons[1].url, null);
  assert.equal(lessons[2].verified, false); assert.equal(lessons[2].url, null);
  assert.deepEqual(catalog.filterLessons(lessons, "portugues neaf", "portugues").map(row => row.id), ["1"]);
  assert.deepEqual(catalog.filterLessons(lessons, "recebido", "geral").map(row => row.id), ["2"]);
  assert.equal(catalog.filterLessons(lessons, "matemática", "portugues").length, 0);
});

test("duração confirmada é exibida e o filtro respeita limites de 1 a 2 horas", async () => {
  assert.equal(catalog.formatLessonDuration(5781), "1:36:21");
  assert.equal(catalog.formatLessonDuration(7200), "2:00:00");
  for (const value of [undefined, null, 0, -1, NaN, 1.5]) assert.equal(catalog.formatLessonDuration(value), null);
  const base = { title: "Aula", professor: "NEAF", disciplineId: "portugues", discipline: "Português", verified: true };
  const lessons = [3599, 3600, 7200, 7201, null].map((durationSeconds, id) => ({ ...base, id: String(id), durationSeconds }));
  assert.deepEqual(catalog.filterLessons(lessons, "", "", "one-to-two-hours").map(row => row.durationSeconds), [3600, 7200]);
  assert.equal(catalog.filterLessons(lessons, "", "").length, 5);
  const rows = [
    { ...base, id: "1", url: "https://youtu.be/abcdefghijk", verification_status: "verificado_link", duration_seconds: "5781" },
    { ...base, id: "2", url: "https://youtu.be/abcdefghijk", verification_status: "nao_verificado", duration_seconds: 5781 },
    { ...base, id: "3", url: "https://youtu.be/abcdefghijk", verification_status: "verificado_link", duration_seconds: null },
  ];
  const loaded = await service.loadLessonCatalog({ query: async () => [rows] });
  assert.deepEqual(loaded.map(row => row.durationSeconds), [5781, null, null]);
});

test("curadoria preserva as 19 aulas e acrescenta gravações com evidência e duração real", () => {
  const manifest = JSON.parse(readFileSync(new URL("../data/curation/neaf-lessons.json", import.meta.url), "utf8"));
  const original = new Set(["Pt7B7RU7AYg", "i83LNpOxJkw", "5JXPOYhvauM", "zpsSV_MQwUA", "JdsxrBhrg8s", "2BLT6nnk_ss", "As7KrwCNckI", "VvQunqrM2eI", "zYKJU5wGn00", "uxerX2ReHSc", "WjvONxw9Nik", "mWSdlnjcDQs", "vXJsa57tVfg", "kh23pfF9EwM", "XmsxkT20iQ8", "yQO69i3YpyM", "PaGWQt1eR0w", "UuQFQDecZsU", "DrvyBFpNp50"]);
  const ids = new Set(manifest.lessons.map(lesson => lesson.videoId));
  assert.equal(ids.size, manifest.lessons.length);
  for (const id of original) assert.ok(ids.has(id));
  const added = manifest.lessons.filter(lesson => !original.has(lesson.videoId));
  assert.ok(added.length >= 12);
  for (const lesson of manifest.lessons) {
    assert.equal(catalog.safeLessonUrl(lesson.url), lesson.url);
    assert.equal(lesson.recordingStatus, "recorded");
    assert.ok(Number.isSafeInteger(lesson.durationSeconds) && lesson.durationSeconds > 0);
    assert.equal(lesson.metadataSourceUrl, "https://www.youtube.com/@NEAF/streams");
    assert.match(lesson.metadataVerifiedAt, /^\d{4}-\d{2}-\d{2}$/);
  }
  for (const lesson of added) {
    assert.ok(lesson.durationSeconds >= 3600 && lesson.durationSeconds <= 7200);
    assert.match(lesson.recordingEvidence, /^Transmitido há /);
    assert.ok(lesson.sourceTitle.includes(lesson.title));
  }
  for (const slug of ["portugues", "matematica", "raciocinio_logico", "informatica", "direito_penal", "direito_processual_penal", "direito_processual_civil", "direito_constitucional", "direito_administrativo"]) assert.ok(added.some(lesson => lesson.disciplineSlug === slug));
});
