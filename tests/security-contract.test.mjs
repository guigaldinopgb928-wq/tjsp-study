import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../supabase/migrations/0001_private_core.sql", import.meta.url), "utf8");
const summaryRoute = fs.readFileSync(new URL("../app/api/study/summary/route.ts", import.meta.url), "utf8");

test("gabarito oficial não tem policy de leitura para authenticated", () => {
  assert.match(migration, /create table if not exists public\.answer_keys/);
  assert.doesNotMatch(migration, /answer_keys for select to authenticated/);
  assert.match(migration, /'answer_keys'/);
});

test("rota de resumo exige sessão autenticada", () => {
  assert.match(summaryRoute, /access\.status !== "authenticated"/);
  assert.match(summaryRoute, /status: 401/);
});

test("o schema preserva a distinção entre resposta oficial e resposta do usuário", () => {
  assert.match(migration, /correct_letter/);
  assert.match(migration, /selected_letter/);
});
