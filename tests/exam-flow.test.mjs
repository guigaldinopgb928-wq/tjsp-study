import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { randomUUID, createHash } from "node:crypto";
import ts from "typescript";
import mysql from "mysql2/promise";
import { databaseConfig } from "../lib/database-config.mjs";

const require = createRequire(import.meta.url);
function loadTs(relative, mocks = {}) {
  const source = readFileSync(new URL(relative, import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", code)((id) => mocks[id] ?? require(id), loaded, loaded.exports);
  return loaded.exports;
}
const questionsModule = loadTs("../lib/server/internal-questions.ts");
const attemptService = loadTs("../lib/server/attempt-service.ts", { "./internal-questions": questionsModule });
const { saveAnswer, finalizeAttempt, confirmAnswer } = attemptService;
const { loadPublicQuestions, loadExamCatalog } = questionsModule;
const { startOfWeek } = loadTs("../lib/study-data.ts", { "@/lib/auth": {}, "@/lib/db": {}, "@/lib/server/internal-questions": {}, "@/lib/server/question-classifications": {} });

async function ensureTestSchema(pool) {
  const [[database]] = await pool.query('SELECT DATABASE() AS name');
  assert.equal(database.name, 'tjspstudy_test');
  await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (version VARCHAR(120) PRIMARY KEY, checksum CHAR(64) NOT NULL, applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3))');
  const [applied] = await pool.query('SELECT version, checksum FROM schema_migrations');
  const known = new Map(applied.map(row => [row.version, row.checksum]));
  for (const filename of readdirSync(new URL('../database/migrations/', import.meta.url)).filter(name => name.endsWith('.sql')).sort()) {
    const sql = readFileSync(new URL(`../database/migrations/${filename}`, import.meta.url), 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');
    if (known.has(filename)) { assert.equal(known.get(filename), checksum); continue; }
    // Earlier test runs created this isolated schema before migration bookkeeping existed.
    const [existing] = filename === '0008_tutor_message_order.sql'
      ? await pool.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tutor_messages' AND COLUMN_NAME = 'sequence_number'")
      : [[]];
    if (!existing.length) for (const statement of sql.split(/;\s*(?:\r?\n|$)/g).map(part => part.trim()).filter(Boolean)) await pool.query(statement);
    await pool.query('INSERT INTO schema_migrations (version,checksum) VALUES (?,?)', [filename, checksum]);
  }
}

test("a semana usa segunda-feira em São Paulo, independente do fuso do host", () => {
  assert.equal(startOfWeek(new Date("2026-10-26T02:30:00Z")), "2026-10-19 03:00:00");
  assert.equal(startOfWeek(new Date("2026-10-26T03:30:00Z")), "2026-10-26 03:00:00");
});

test("exercícios editoriais usam a mesma elegibilidade no treino e na correção", { skip: !process.env.MYSQL_TEST_URL, timeout: 60000 }, async (suite) => {
  const config = databaseConfig(process.env.MYSQL_TEST_URL);
  assert.equal(config.database, "tjspstudy_test", "Os testes só podem escrever no banco isolado tjspstudy_test");
  const pool = mysql.createPool({ ...config, connectionLimit: 4 });
  const owner = randomUUID(), document = randomUUID(), exam = randomUUID(), question = randomUUID();
  const sourceHash = randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", "");
  const evidence = { stem: "Qual é o resultado de 2 + 2?", correct_letter: "B", question_page: 1, answer_page: 2, options: { A: "3", B: "4", C: "5", D: "6", E: "7" } };
  async function tx(fn) {
    const db = await pool.getConnection();
    try { await db.beginTransaction(); const result = await fn(db); await db.commit(); return result; }
    catch (error) { await db.rollback(); throw error; }
    finally { db.release(); }
  }
  const studyApi = loadTs("../lib/server/study-api.ts", { "@/lib/auth": {}, "@/lib/db": {} });
  const routeMocks = {
    "@/lib/db": { withTransaction: tx },
    "@/lib/server/study-api": { ...studyApi, getAuthorizedAdmin: async () => ({ userId: owner, db: pool }) },
    "@/lib/server/attempt-service": attemptService,
    "@/lib/server/exam-blueprint": loadTs("../lib/server/exam-blueprint.ts", { "./question-classifications": loadTs("../lib/server/question-classifications.ts"), "./study-api": studyApi, "./attempt-service": attemptService }),
    "@/lib/server/internal-questions": questionsModule,
  };
  const attemptsRoute = loadTs("../app/api/attempts/route.ts", routeMocks);
  const activeRoute = loadTs("../app/api/attempts/[id]/route.ts", routeMocks);
  const resultsRoute = loadTs("../app/api/attempts/[id]/results/route.ts", routeMocks);
  const errorsRoute = loadTs("../app/api/errors/route.ts", routeMocks);
  const reviewRoute = loadTs("../app/api/errors/[id]/review/route.ts", routeMocks);
  const examsRoute = loadTs("../app/api/exams/route.ts", routeMocks);
  const context = (id) => ({ params: Promise.resolve({ id }) });
  const createAttempt = (input) => attemptsRoute.POST({ json: async () => input });
  let practiceId;
  try {
    await ensureTestSchema(pool);
    await pool.query("INSERT INTO profiles (id) VALUES (?)", [owner]);
    await pool.query("INSERT INTO source_documents (id,title,source_type) VALUES (?,'Apostila de integração','apostila')", [document]);
    await pool.query("INSERT INTO source_assets (document_id,sha256,private_path,size_bytes,page_count,extraction_version) VALUES (?,?,'data/private/test-editorial.pdf',1,2,'test')", [document, sourceHash]);
    for (const page of [1, 2]) await pool.query("INSERT INTO source_pages (id,document_id,page_number,body_text,text_sha256,text_length,extraction_status) VALUES (?,?,?,'Texto de teste',?,14,'extraido')", [randomUUID(), document, page, sourceHash]);
    await pool.query("INSERT INTO exam_books (id,year,exam_name,question_count,source_document_id,answer_document_id,ingestion_status,answer_match_status) VALUES (?,NULL,'Apostila de integração',1,?,?,'treino_validado','gabarito_editorial_conferido')", [exam, document, document]);
    await pool.query("INSERT INTO questions (id,exam_id,question_number,stem,source_page_number,ingestion_status) VALUES (?,?,1,?,1,'revisado')", [question, exam, evidence.stem]);
    for (const [letter, text] of Object.entries(evidence.options)) await pool.query("INSERT INTO question_options (id,question_id,option_letter,option_text) VALUES (?,?,?,?)", [randomUUID(), question, letter, text]);
    await pool.query("INSERT INTO answer_keys (question_id,correct_letter,source_document_id,is_official,checked_at) VALUES (?,'B',?,0,UTC_TIMESTAMP(3))", [question, document]);

    await suite.test("verificação vinculada ao texto é obrigatória; apostila nunca vira prova oficial", async () => {
      assert.equal((await loadPublicQuestions(pool, { examId: exam, limit: 5 })).total, 0);
      await pool.query("INSERT INTO apostila_question_checks (question_id,source_document_id,source_sha256,method,evidence_json) VALUES (?,?,?,'apostila_text_review_v1',?)", [question, document, sourceHash, JSON.stringify(evidence)]);
      const eligible = await loadPublicQuestions(pool, { examId: exam, limit: 5 });
      assert.equal(eligible.total, 1);
      assert.equal(eligible.questions[0].exam_books.year, null);
      assert.equal(eligible.questions[0].exam_books.source_type, "apostila");
      assert.deepEqual(eligible.questions[0].source_pages, []);
      assert.doesNotMatch(JSON.stringify(eligible.questions), /correct_letter|answer_page|evidence_json|official_letters|editorial_letters/);
      assert.equal((await loadPublicQuestions(pool, { examId: exam, officialOnly: true, limit: 5 })).total, 0);
      assert.equal((await loadExamCatalog(pool)).some((row) => row.id === exam), false);
      const sourceResponse = await examsRoute.GET({ nextUrl: new URL("http://localhost/api/exams?catalog=practice") });
      const sources = await sourceResponse.json();
      assert.equal(sources.exams.find((row) => row.id === exam).source_type, "apostila");
      const catalog = await (await examsRoute.GET({ nextUrl: new URL("http://localhost/api/exams") })).json();
      assert.equal(catalog.exams.some((row) => row.id === exam), false);
      const historical = await createAttempt({ mode: "historical", exam_id: exam, total: 1 });
      assert.equal(historical.status, 404);
      const mixed = await createAttempt({ mode: "mixed", exam_id: exam, total: 1 });
      assert.equal(mixed.status, 422);
      assert.equal((await mixed.json()).error.code, "invalid_mixed_blueprint");
      const practice = await createAttempt({ mode: "practice", question_id: question, total: 1 });
      assert.equal(practice.status, 201);
      const created = await practice.json();
      practiceId = created.attempt.id;
      assert.doesNotMatch(JSON.stringify(created), /correct_letter|answer_page|evidence_json|official_letters|editorial_letters/);
    });

    await suite.test("alterações da fonte, enunciado, opções e chave invalidam também a correção", async () => {
      const passage = randomUUID();
      await pool.query("INSERT INTO passages (id,exam_id,body) VALUES (?,?,'Gabarito que não pode aparecer no treino')", [passage, exam]);
      await pool.query("UPDATE source_pages SET rendered_path='data/private/test-editorial-answers.png' WHERE document_id=? AND page_number=2", [document]);
      const mutations = [
        ["UPDATE answer_keys SET is_official=1 WHERE question_id=?", [question], "UPDATE answer_keys SET is_official=0 WHERE question_id=?", [question]],
        ["UPDATE answer_keys SET checked_at=NULL WHERE question_id=?", [question], "UPDATE answer_keys SET checked_at=UTC_TIMESTAMP(3) WHERE question_id=?", [question]],
        ["UPDATE answer_keys SET correct_letter='A' WHERE question_id=?", [question], "UPDATE answer_keys SET correct_letter='B' WHERE question_id=?", [question]],
        ["UPDATE questions SET stem='Texto alterado' WHERE id=?", [question], "UPDATE questions SET stem=? WHERE id=?", [evidence.stem, question]],
        ["UPDATE question_options SET option_text='alterado' WHERE question_id=? AND option_letter='A'", [question], "UPDATE question_options SET option_text='3' WHERE question_id=? AND option_letter='A'", [question]],
        ["UPDATE question_options SET option_text='3 ' WHERE question_id=? AND option_letter='A'", [question], "UPDATE question_options SET option_text='3' WHERE question_id=? AND option_letter='A'", [question]],
        ["UPDATE questions SET ingestion_status='pendente' WHERE id=?", [question], "UPDATE questions SET ingestion_status='revisado' WHERE id=?", [question]],
        ["UPDATE questions SET image_required=1 WHERE id=?", [question], "UPDATE questions SET image_required=0 WHERE id=?", [question]],
        ["UPDATE questions SET passage_id=? WHERE id=?", [passage, question], "UPDATE questions SET passage_id=NULL WHERE id=?", [question]],
        ["INSERT INTO question_source_pages (question_id,source_page_id) SELECT ?,id FROM source_pages WHERE document_id=? AND page_number=2", [question, document], "DELETE FROM question_source_pages WHERE question_id=?", [question]],
        ["UPDATE apostila_question_checks SET source_sha256=REPEAT('0',64) WHERE question_id=?", [question], "UPDATE apostila_question_checks SET source_sha256=? WHERE question_id=?", [sourceHash, question]],
        ["UPDATE apostila_question_checks SET evidence_json=? WHERE question_id=?", [JSON.stringify({ ...evidence, answer_page: 999 }), question], "UPDATE apostila_question_checks SET evidence_json=? WHERE question_id=?", [JSON.stringify(evidence), question]],
      ];
      for (const [change, args, restore, restoreArgs] of mutations) {
        try {
          await pool.query(change, args);
          assert.equal((await loadPublicQuestions(pool, { examId: exam, limit: 5 })).total, 0, change);
          const active = await (await activeRoute.GET({}, context(practiceId))).json();
          assert.deepEqual(active.items[0].questions.source_pages, []);
          assert.doesNotMatch(active.items[0].questions.stem, /Gabarito que não pode aparecer/);
          await assert.rejects(tx((db) => finalizeAttempt(db, owner, practiceId)), { code: "official_key_incomplete" });
          const [rows] = await pool.query("SELECT status FROM attempts WHERE id=?", [practiceId]);
          assert.equal(rows[0].status, "em_andamento");
        } finally { await pool.query(restore, restoreArgs); }
      }
      const [sessions] = await pool.query("SELECT id FROM study_sessions WHERE user_id=?", [owner]);
      assert.equal(sessions.length, 0);
      assert.equal((await loadPublicQuestions(pool, { examId: exam, limit: 5 })).total, 1);
    });

    await suite.test("gabarito permanece oculto antes da submissão; erro editorial permite revisão", async () => {
      const active = await activeRoute.GET({}, context(practiceId));
      assert.equal(active.status, 200);
      const activeBody = await active.json();
      assert.doesNotMatch(JSON.stringify(activeBody), /correct_letter|answer_page|evidence_json|official_letters|editorial_letters/);
      assert.deepEqual(activeBody.items[0].questions.source_pages, []);
      assert.equal((await resultsRoute.GET({}, context(practiceId))).status, 409);
      await tx((db) => saveAnswer(db, owner, practiceId, question, "A", 3));
      assert.equal((await tx((db) => finalizeAttempt(db, owner, practiceId))).attempt.wrong_count, 1);
      const result = await (await resultsRoute.GET({}, context(practiceId))).json();
      assert.equal(result.items[0].correct_letter, "B");
      assert.equal(result.items[0].key_source, "editorial");
      assert.equal(result.items[0].official_letter, null);
      const snapshot = typeof result.attempt.results === "string" ? JSON.parse(result.attempt.results) : result.attempt.results;
      assert.deepEqual(snapshot.official_letters, {});
      assert.equal(snapshot.editorial_letters[question], "B");
      const notebook = await (await errorsRoute.GET()).json();
      const error = notebook.errors.find((row) => row.question_id === question);
      assert.equal(error.key_source, "editorial");
      assert.equal(error.correct_letter, "B");
      const review = await reviewRoute.POST({}, context(error.id));
      assert.equal(review.status, 200);
      const { attempt_id: reviewId } = await review.json();
      const reviewActive = await (await activeRoute.GET({}, context(reviewId))).json();
      assert.doesNotMatch(JSON.stringify(reviewActive), /correct_letter|answer_page|evidence_json|official_letters|editorial_letters/);
      await tx((db) => saveAnswer(db, owner, reviewId, question, "B", 3));
      assert.equal((await tx((db) => finalizeAttempt(db, owner, reviewId))).attempt.correct_count, 1);
      const [queue] = await pool.query("SELECT consecutive_correct FROM error_queue WHERE id=?", [error.id]);
      assert.equal(queue[0].consecutive_correct, 1);
    });
    await suite.test("correção por resposta é persistida, isolada e não duplica o caderno ao finalizar", async () => {
      const created = await (await createAttempt({mode:"practice",question_id:question,total:1})).json();
      const id=created.attempt.id;
      const [[before]]=await pool.query("SELECT times_wrong FROM error_queue WHERE user_id=? AND question_id=?",[owner,question]);
      await assert.rejects(tx(db=>confirmAnswer(db,randomUUID(),id,question,"A")),{code:"attempt_not_found"});
      await assert.rejects(tx(db=>confirmAnswer(db,owner,id,randomUUID(),"A")),{code:"question_not_in_attempt"});
      const feedbacks=await Promise.all([tx(db=>confirmAnswer(db,owner,id,question,"A")),tx(db=>confirmAnswer(db,owner,id,question,"A"))]);
      assert.equal(feedbacks.filter(x=>!x.idempotent).length,1);
      assert.ok(feedbacks.every(x=>x.correctLetter==="B"&&!x.isCorrect&&x.keySource==="editorial"));
      await assert.rejects(tx(db=>saveAnswer(db,owner,id,question,"B")),{code:"answer_already_confirmed"});
      await assert.rejects(tx(db=>confirmAnswer(db,owner,id,question,"B")),{code:"answer_already_confirmed"});
      const resumed=await (await activeRoute.GET({},context(id))).json();
      assert.equal(resumed.answers[0].feedback.correctLetter,"B");
      const notebook=await (await errorsRoute.GET()).json();
      assert.equal(notebook.errors.find(x=>x.question_id===question).selected_letter,"A");
      const [[during]]=await pool.query("SELECT times_wrong FROM error_queue WHERE user_id=? AND question_id=?",[owner,question]);
      assert.equal(Number(during.times_wrong),Number(before.times_wrong)+1);
      const final=await tx(db=>finalizeAttempt(db,owner,id));assert.equal(final.correction.wrong,1);
      const [[after]]=await pool.query("SELECT times_wrong FROM error_queue WHERE user_id=? AND question_id=?",[owner,question]);
      assert.equal(Number(after.times_wrong),Number(during.times_wrong));
    });
  } finally {
    await pool.query("DELETE FROM profiles WHERE id=?", [owner]);
    await pool.query("DELETE FROM exam_books WHERE id=?", [exam]);
    await pool.query("DELETE FROM source_pages WHERE document_id=?", [document]);
    await pool.query("DELETE FROM source_assets WHERE document_id=?", [document]);
    await pool.query("DELETE FROM source_documents WHERE id=?", [document]);
    await pool.end();
  }
});

test("fluxo transacional de provas em MySQL/MariaDB real", { skip: !process.env.MYSQL_TEST_URL, timeout: 60000 }, async (suite) => {
  const config = databaseConfig(process.env.MYSQL_TEST_URL);
  assert.equal(config.database, "tjspstudy_test", "Os testes só podem escrever no banco isolado tjspstudy_test");
  const pool = mysql.createPool({ ...config, connectionLimit: 6 });
  const owner = randomUUID(), other = randomUUID(), exam = randomUUID(), officialDocument = randomUUID();
  const questionIds = [randomUUID(), randomUUID(), randomUUID()];
  const now = new Date("2026-10-23T12:00:00Z");
  async function tx(fn) {
    const db = await pool.getConnection();
    try { await db.beginTransaction(); const result = await fn(db); await db.commit(); return result; }
    catch (error) { await db.rollback(); throw error; }
    finally { db.release(); }
  }
  async function attempt({ ids = questionIds, mode = "prova_original", deadline = null } = {}) {
    const id = randomUUID();
    await pool.query("INSERT INTO attempts (id,user_id,exam_id,mode,status,question_count,started_at,deadline_at) VALUES (?,?,?,?,?,?,?,?)", [id, owner, exam, mode, "em_andamento", ids.length, new Date(now.getTime() - 120000), deadline]);
    for (const [position, question] of ids.entries()) await pool.query("INSERT INTO attempt_items (id,attempt_id,question_id,position) VALUES (?,?,?,?)", [randomUUID(), id, question, position]);
    return id;
  }
  try {
    await ensureTestSchema(pool);
    await pool.query("INSERT INTO profiles (id) VALUES (?), (?)", [owner, other]);
    await pool.query("INSERT INTO source_documents (id,title,source_type) VALUES (?,'Prova de integração','prova')", [officialDocument]);
    await pool.query("INSERT INTO exam_books (id,year,exam_name,question_count,ingestion_status,answer_match_status,source_document_id) VALUES (?,2024,'Teste de integração',3,'validado','validado',?)", [exam, officialDocument]);
    for (const [index, id] of questionIds.entries()) {
      await pool.query("INSERT INTO questions (id,exam_id,question_number,stem,ingestion_status) VALUES (?,?,?,?, 'revisado')", [id, exam, index + 1, `Questão de integração ${index + 1}`]);
      for (const letter of "ABCDE") await pool.query("INSERT INTO question_options (id,question_id,option_letter,option_text) VALUES (?,?,?,?)", [randomUUID(), id, letter, `Opção ${letter}`]);
      await pool.query("INSERT INTO answer_keys (question_id,correct_letter,is_official) VALUES (?,'A',1)", [id]);
    }

    await suite.test("elegibilidade exige chave oficial e cinco alternativas; catálogo só libera prova completa", async () => {
      const available = await loadPublicQuestions(pool, { examId: exam, limit: 10 });
      assert.equal(available.questions.length, 3);
      assert.equal("correct_letter" in available.questions[0], false);
      assert.equal((await loadExamCatalog(pool)).find((item) => item.id === exam).available, true);
      await pool.query("DELETE FROM question_options WHERE question_id = ? AND option_letter = 'E'", [questionIds[2]]);
      assert.equal((await loadPublicQuestions(pool, { examId: exam, limit: 10 })).total, 2);
      assert.equal((await loadExamCatalog(pool)).find((item) => item.id === exam).available, false);
      await pool.query("INSERT INTO question_options (id,question_id,option_letter,option_text) VALUES (?,?,'E','Opção E')", [randomUUID(), questionIds[2]]);
      await pool.query("UPDATE answer_keys SET is_official = 0 WHERE question_id = ?", [questionIds[2]]);
      assert.equal((await loadPublicQuestions(pool, { examId: exam, limit: 10 })).total, 2);
      await pool.query("UPDATE answer_keys SET is_official = 1 WHERE question_id = ?", [questionIds[2]]);
    });

    await suite.test("autorização, pertencimento e prazo são aplicados antes de salvar", async () => {
      const id = await attempt();
      await assert.rejects(tx((db) => saveAnswer(db, other, id, questionIds[0], "A", 1, now)), { code: "attempt_not_found" });
      await assert.rejects(tx((db) => saveAnswer(db, owner, id, randomUUID(), "A", 1, now)), { code: "question_not_in_attempt" });
      await assert.rejects(tx((db) => saveAnswer(db, owner, id, questionIds[0], "Z", 1, now)), { code: "invalid_option" });
      const expired = await attempt({ deadline: new Date(now.getTime() - 1000) });
      await assert.rejects(tx((db) => saveAnswer(db, owner, expired, questionIds[0], "A", 1, now)), { code: "attempt_expired" });
    });

    await suite.test("duas submissões concorrentes corrigem uma vez e preservam respostas em branco", async () => {
      const id = await attempt();
      await tx((db) => saveAnswer(db, owner, id, questionIds[0], "A", 12, now));
      await tx((db) => saveAnswer(db, owner, id, questionIds[1], "B", 10, now));
      const results = await Promise.all([tx((db) => finalizeAttempt(db, owner, id, now)), tx((db) => finalizeAttempt(db, owner, id, now))]);
      assert.equal(results.filter((result) => result.idempotent).length, 1);
      const [rows] = await pool.query("SELECT * FROM attempts WHERE id = ?", [id]);
      assert.equal(rows[0].correct_count, 1); assert.equal(rows[0].wrong_count, 1); assert.equal(rows[0].blank_count, 1);
      assert.equal((typeof rows[0].results === "string" ? JSON.parse(rows[0].results) : rows[0].results).official_letters[questionIds[0]], "A");
      const [errors] = await pool.query("SELECT times_wrong FROM error_queue WHERE user_id = ?", [owner]);
      assert.equal(errors.length, 2); assert.ok(errors.every((error) => error.times_wrong === 1));
      const [sessions] = await pool.query("SELECT minutes_studied FROM study_sessions WHERE notes = ?", [`Tentativa ${id}`]);
      assert.equal(sessions.length, 1); assert.equal(sessions[0].minutes_studied, 2);
      await assert.rejects(tx((db) => saveAnswer(db, owner, id, questionIds[0], "B", 12, now)), { code: "attempt_not_editable" });
    });

    await suite.test("submissão aguarda autosave em andamento e corrige o último valor confirmado", async () => {
      const id = await attempt({ ids: [questionIds[0]] });
      const writer = await pool.getConnection();
      try {
        await writer.beginTransaction();
        await saveAnswer(writer, owner, id, questionIds[0], "A", 1, now);
        const submitted = tx((db) => finalizeAttempt(db, owner, id, now));
        await writer.commit();
        assert.equal((await submitted).attempt.correct_count, 1);
      } finally { writer.release(); }
    });

    await suite.test("gabarito incompleto aborta sem correção parcial nem registros de estudo", async () => {
      const id = await attempt();
      await pool.query("UPDATE answer_keys SET is_official = 0 WHERE question_id = ?", [questionIds[0]]);
      await assert.rejects(tx((db) => finalizeAttempt(db, owner, id, now)), { code: "official_key_incomplete" });
      const [rows] = await pool.query("SELECT status FROM attempts WHERE id = ?", [id]);
      assert.equal(rows[0].status, "em_andamento");
      const [sessions] = await pool.query("SELECT id FROM study_sessions WHERE notes = ?", [`Tentativa ${id}`]);
      assert.equal(sessions.length, 0);
      await pool.query("UPDATE answer_keys SET is_official = 1 WHERE question_id = ?", [questionIds[0]]);
    });

    await suite.test("revisões corretas espaçam, a errada reinicia, e retries não duplicam eventos", async () => {
      for (let index = 0; index < 2; index++) {
        const id = await attempt({ ids: [questionIds[1]], mode: "revisao" });
        await tx((db) => saveAnswer(db, owner, id, questionIds[1], "A", 10, now));
        await tx((db) => finalizeAttempt(db, owner, id, now));
        await tx((db) => finalizeAttempt(db, owner, id, now));
      }
      const [right] = await pool.query("SELECT * FROM error_queue WHERE user_id = ? AND question_id = ?", [owner, questionIds[1]]);
      assert.equal(right[0].consecutive_correct, 2); assert.equal(right[0].interval_days, 3); assert.equal(right[0].times_right_in_review, 2);
      assert.equal(right[0].status, "revisado");
      assert.equal(new Date(right[0].next_review_at).getTime(), now.getTime() + 3 * 86400000);
      const id = await attempt({ ids: [questionIds[1]], mode: "revisao" });
      await tx((db) => saveAnswer(db, owner, id, questionIds[1], "C", 10, now));
      await tx((db) => finalizeAttempt(db, owner, id, now));
      const [wrong] = await pool.query("SELECT * FROM error_queue WHERE user_id = ? AND question_id = ?", [owner, questionIds[1]]);
      assert.equal(wrong[0].consecutive_correct, 0); assert.equal(wrong[0].interval_days, 1); assert.equal(wrong[0].times_wrong, 2);
      assert.equal(wrong[0].status, "pendente");
      const [events] = await pool.query("SELECT id FROM review_events WHERE user_id = ? AND question_id = ?", [owner, questionIds[1]]);
      assert.equal(events.length, 3);
    });

    await suite.test("caderno retorna mais de cem erros completos e isola o proprietário", async () => {
      const extraIds = Array.from({ length: 101 }, () => randomUUID());
      await pool.query("INSERT INTO questions (id,exam_id,question_number,stem,ingestion_status) VALUES ?", [extraIds.map((id, index) => [id, exam, index + 4, `Questão extra ${index + 4}`, "revisado"])]);
      await pool.query("INSERT INTO question_options (id,question_id,option_letter,option_text) VALUES ?", [extraIds.flatMap(id => [..."ABCDE"].map(letter => [randomUUID(), id, letter, `Opção ${letter}`]))]);
      await pool.query("INSERT INTO answer_keys (question_id,correct_letter,is_official) VALUES ?", [extraIds.map(id => [id, "A", 1])]);
      const id = await attempt({ ids: extraIds, mode: "lista" });
      const result = await tx(db => finalizeAttempt(db, owner, id, now));
      assert.equal(result.attempt.blank_count, 101);
      const studyApi = loadTs("../lib/server/study-api.ts", { "@/lib/auth": {}, "@/lib/db": {} });
      let userId = owner;
      const route = loadTs("../app/api/errors/route.ts", {
        "@/lib/server/study-api": { ...studyApi, getAuthorizedAdmin: async () => ({ userId, db: pool }) },
        "@/lib/server/internal-questions": questionsModule,
      });
      const response = await route.GET();
      assert.equal(response.status, 200);
      const body = await response.json();
      const [[stored]] = await pool.query("SELECT COUNT(*) AS total FROM error_queue WHERE user_id=? AND status <> 'arquivado'", [owner]);
      assert.equal(body.errors.length, Number(stored.total));
      assert.ok(body.errors.length > 100);
      for (const question of extraIds) {
        const error = body.errors.find(row => row.question_id === question);
        assert.equal(error.selected_letter, null);
        assert.equal(error.correct_letter, "A");
        assert.equal(error.options.length, 5);
      }
      await pool.query("DELETE FROM answer_keys WHERE question_id=?", [extraIds[0]]);
      const withoutKey = await (await route.GET()).json();
      assert.equal(withoutKey.errors.length, body.errors.length);
      const retained = withoutKey.errors.find(row => row.question_id === extraIds[0]);
      assert.equal(retained.correct_letter, null);
      assert.equal(retained.key_source, null);
      assert.equal(retained.options.length, 5);
      userId = other;
      assert.deepEqual((await (await route.GET()).json()).errors, []);
    });
  } finally {
    await pool.query("DELETE FROM profiles WHERE id IN (?,?)", [owner, other]);
    await pool.query("DELETE FROM exam_books WHERE id = ?", [exam]);
    await pool.query("DELETE FROM source_documents WHERE id = ?", [officialDocument]);
    await pool.end();
  }
});


