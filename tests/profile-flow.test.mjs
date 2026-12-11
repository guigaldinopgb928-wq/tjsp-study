import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { Buffer, File } from "node:buffer";
import ts from "typescript";
import sharp from "sharp";
import mysql from "mysql2/promise";
import { databaseConfig } from "../lib/database-config.mjs";

const require = createRequire(import.meta.url);
function loadTs(path, mocks = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", code)(id => mocks[id] ?? require(id), loaded, loaded.exports);
  return loaded.exports;
}
const shared = loadTs("../lib/profile.ts");
const input = loadTs("../lib/server/profile-input.ts", { "@/lib/profile": shared });
const service = loadTs("../lib/server/profile.ts");
const studyApi = loadTs("../lib/server/study-api.ts", { "@/lib/auth": {}, "@/lib/db": {} });
const picture = format => sharp({ create: { width: 32, height: 24, channels: 3, background: "#d91f35" } })[format]().toBuffer();
function profileRequest(name = "Gui", photo, extra = {}) {
  const form = new globalThis.FormData();
  form.set("displayName", name);
  if (photo) form.set("avatar", new File([photo.data], photo.name || "avatar.png", { type: photo.type || "image/png" }));
  for (const [key, value] of Object.entries(extra)) form.set(key, value);
  return new globalThis.Request("http://localhost/api/profile", { method: "PATCH", body: form });
}

test("nome valida limites, espaços e controles, e iniciais não dependem do e-mail", () => {
  assert.equal(input.validateDisplayName("  Maria Silva  "), "Maria Silva");
  assert.equal(shared.profileInitials("Maria Silva"), "MS");
  assert.equal(shared.profileInitials(""), "—");
  for (const value of [null, "  ", "a".repeat(161), "Gui\u0000", "Gui\u202e"]) assert.throws(() => input.validateDisplayName(value));
});

test("PNG, JPEG e WebP reais são decodificados, normalizados e preservam somente pixels", async () => {
  for (const [format, mime] of [["png", "image/png"], ["jpeg", "image/jpeg"], ["webp", "image/webp"]]) {
    const original = await picture(format);
    const normalized = await input.normalizeAvatar(Buffer.concat([original, Buffer.from("<script>alert(1)</script>")]), mime);
    const metadata = await sharp(normalized).metadata();
    assert.equal(metadata.format, "webp"); assert.equal(metadata.width, 32); assert.equal(metadata.height, 24);
    assert.equal(normalized.includes(Buffer.from("<script>")), false);
  }
});

test("rejeita SVG, tipo falso, imagem truncada, arquivo vazio, excesso de bytes e pixels", async () => {
  const png = await picture("png");
  for (const [bytes, mime, status] of [
    [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'), "image/png", 422],
    [png, "image/svg+xml", 415], [png, "image/jpeg", 422], [png.subarray(0, 32), "image/png", 422],
    [Buffer.alloc(0), "image/png", 422], [Buffer.alloc(shared.MAX_AVATAR_BYTES + 1), "image/png", 413],
  ]) await assert.rejects(() => input.normalizeAvatar(bytes, mime), error => error.status === status);
  const oversized = await sharp({ create: { width: 4096, height: 4096, channels: 3, background: "white" } }).png().toBuffer();
  await assert.rejects(() => input.normalizeAvatar(oversized, "image/png"), error => error.status === 422);
});

test("formulário ignora nome de arquivo, rejeita caminhos/IDs extras e limita corpo sem Content-Length", async () => {
  const photo = { data: await picture("png"), name: "../../public/payload.svg" };
  const parsed = await input.parseProfileUpdate(profileRequest(" Maria ", photo));
  assert.equal(parsed.displayName, "Maria"); assert.equal((await sharp(parsed.avatar).metadata()).format, "webp");
  for (const extra of [{ avatarPath: "../../.env.local" }, { userId: randomUUID() }, { email: "changed@example.test" }, { removeAvatar: "true" }]) {
    await assert.rejects(() => input.parseProfileUpdate(profileRequest("Maria", photo, extra)), error => error.status === 422);
  }
  const tooLarge = new globalThis.Request("http://localhost/api/profile", { method: "PATCH", headers: { "content-type": "multipart/form-data; boundary=test" }, body: Buffer.alloc(shared.MAX_AVATAR_BYTES + 20 * 1024) });
  assert.equal(tooLarge.headers.get("content-length"), null);
  await assert.rejects(() => input.parseProfileUpdate(tooLarge), error => error.status === 413);
});

test("perfil e foto negam sessão ausente ou usuário não proprietário antes de ler dados", async () => {
  for (const [state, status] of [["unauthenticated", 401], ["forbidden", 403], ["not_configured", 503]]) {
    const authorization = loadTs("../lib/server/study-api.ts", {
      "@/lib/auth": { getPrivateAccess: async () => ({ status: state }) },
      "@/lib/db": { getDb: () => { throw new Error("Não pode consultar o banco"); } },
    });
    const route = loadTs("../app/api/profile/route.ts", { "@/lib/server/study-api": authorization, "@/lib/server/profile": {}, "@/lib/server/profile-input": {} });
    const avatar = loadTs("../app/api/profile/avatar/route.ts", { "@/lib/server/study-api": authorization });
    assert.equal((await route.GET()).status, status);
    assert.equal((await route.PATCH(null)).status, status);
    assert.equal((await avatar.GET()).status, status);
  }
});

test("perfil persiste nome/foto, isola proprietários, rejeita ID/caminho e remove foto no MySQL", { skip: !process.env.MYSQL_TEST_URL }, async () => {
  const config = databaseConfig(process.env.MYSQL_TEST_URL);
  assert.equal(config.database, "tjspstudy_test", "Este teste só pode escrever no banco isolado tjspstudy_test");
  const pool = mysql.createPool({ ...config, connectionLimit: 3 });
  const owner = randomUUID(), other = randomUUID();
  const authorization = { ...studyApi, getAuthorizedAdmin: async () => ({ userId: owner, db: pool }) };
  const route = loadTs("../app/api/profile/route.ts", { "@/lib/server/study-api": authorization, "@/lib/server/profile": service, "@/lib/server/profile-input": input });
  const avatar = loadTs("../app/api/profile/avatar/route.ts", { "@/lib/server/study-api": authorization });
  try {
    await pool.query(readFileSync(new URL("../database/migrations/0011_profile_avatars.sql", import.meta.url), "utf8"));
    await pool.query("INSERT INTO profiles (id,email,display_name) VALUES (?,?,'Inicial'), (?,?,'Outro')", [owner, `${owner}@example.test`, other, `${other}@example.test`]);
    const original = { data: await picture("png"), name: "../../public/injected.png" };
    const result = await route.PATCH(profileRequest("Nome salvo", original));
    assert.equal(result.status, 200);
    const { profile } = await result.json();
    assert.equal(profile.displayName, "Nome salvo"); assert.equal(profile.email, `${owner}@example.test`);
    assert.match(profile.avatarUrl, /^\/api\/profile\/avatar\?v=[\da-f-]+$/);
    assert.deepEqual((await (await route.GET()).json()).profile, profile);
    const image = await avatar.GET(new globalThis.Request(`http://localhost/api/profile/avatar?userId=${other}&path=../../.env.local`));
    assert.equal(image.status, 200); assert.equal(image.headers.get("content-type"), "image/webp");
    assert.equal(image.headers.get("cache-control"), "private, no-store"); assert.equal(image.headers.get("x-content-type-options"), "nosniff");
    assert.equal((await sharp(Buffer.from(await image.arrayBuffer())).metadata()).format, "webp");
    assert.equal((await service.loadProfile(pool, other)).displayName, "Outro");
    assert.equal((await service.loadProfile(pool, other)).avatarUrl, null);
    assert.equal((await route.PATCH(profileRequest("Ataque", null, { userId: other }))).status, 422);
    assert.equal((await route.PATCH(profileRequest("Ataque", null, { avatarPath: "../../.env.local" }))).status, 422);
    const invalid = await route.PATCH(profileRequest("Não salvar", { data: Buffer.from("invalid"), type: "image/png" }));
    assert.equal(invalid.status, 422);
    assert.equal((await service.loadProfile(pool, owner)).displayName, "Nome salvo");
    const replaced = await route.PATCH(profileRequest("Nome salvo", { data: await picture("jpeg"), type: "image/jpeg" }));
    assert.equal(replaced.status, 200); assert.notEqual((await replaced.json()).profile.avatarUrl, profile.avatarUrl);
    assert.equal((await route.PATCH(profileRequest("Sem foto", null, { removeAvatar: "true" }))).status, 200);
    assert.equal((await avatar.GET()).status, 404);
    assert.equal((await service.loadProfile(pool, owner)).avatarUrl, null);
  } finally {
    await pool.query("DELETE FROM profiles WHERE id IN (?,?)", [owner, other]);
    await pool.end();
  }
});
