import "./load-env.mjs";
import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import mysql from "mysql2/promise";
import { databaseConfig } from "../lib/database-config.mjs";
import { privatePath } from "./material-validation.mjs";

const document = JSON.parse(await readFile("data/private/materials/edital-02-2026.json", "utf8"));
const raw = await readFile(privatePath(process.cwd(), document.private_path));
const hash = (value) => createHash("sha256").update(value).digest("hex");
if (hash(raw) !== document.sha256 || raw.length !== document.size_bytes || !raw.subarray(0, 5).equals(Buffer.from("%PDF-"))) throw new Error("edital_pdf_mismatch");
for (const page of document.pages) if (hash(page.body_text) !== page.text_sha256) throw new Error("edital_page_mismatch");
const rubric = document.rubric;
const normalized = (text) => text.replace(/\s+/gu, " ").trim();
const source = document.pages.filter((page) => page.page_number >= rubric.source_page_start && page.page_number <= rubric.source_page_end).map((page) => page.body_text).join(" ");
if (!normalized(source).includes(normalized(rubric.source_excerpt))) throw new Error("rubric_source_mismatch");
if (process.argv.includes("--dry-run")) { console.log(JSON.stringify({ valid: true, indexed_pages: document.pages.length, rubric: rubric.version })); }
else {
  const config = databaseConfig();
  const testDatabase = process.argv.find((arg) => arg.startsWith("--database="))?.slice(11);
  if (testDatabase) { if (!["tjspstudy_e2e", "tjspstudy_test"].includes(testDatabase) || !["localhost", "127.0.0.1"].includes(config.host)) throw new Error("invalid_test_database"); config.database = testDatabase; }
  const db = await mysql.createConnection(config);
  try {
    const [users] = await db.query("SELECT id FROM profiles ORDER BY created_at LIMIT 2");
    const userId = process.argv.find((arg) => arg.startsWith("--user="))?.slice(7) ?? (users.length === 1 ? users[0].id : null);
    if (!userId || !/^[a-f0-9-]{36}$/i.test(userId)) throw new Error("specify_rubric_owner_with_user");
    await db.beginTransaction();
    await db.query("INSERT INTO source_documents (id,title,source_type,source_year,source_url,source_filename,edition,license_type,verified_at) VALUES (?,?,'edital',2026,?,'DEJESP-4542-2026-10-19.pdf','02/2026','uso_privado',UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE source_url=VALUES(source_url)", [document.id, document.title, document.source_url]);
    await db.query("INSERT INTO source_assets (document_id,sha256,private_path,size_bytes,page_count,extraction_version) VALUES (?,?,?,?,?,'edital-scoped-v1') ON DUPLICATE KEY UPDATE document_id=document_id", [document.id, document.sha256, document.private_path, document.size_bytes, document.page_count]);
    for (const page of document.pages) await db.query("INSERT INTO source_pages (id,document_id,page_number,body_text,text_sha256,text_length,extraction_status,has_visual) VALUES (?,?,?,?,?,?,'extraido',0) ON DUPLICATE KEY UPDATE id=id", [page.id, document.id, page.page_number, page.body_text, page.text_sha256, page.text_length]);
    await db.query("INSERT INTO essay_rubrics (id,version,title,source_document_id,source_page_start,source_page_end,source_excerpt,source_sha256,criteria_json,max_score,verified_by,scoring_mode) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE id=id", [rubric.id, rubric.version, rubric.title, document.id, rubric.source_page_start, rubric.source_page_end, rubric.source_excerpt, document.sha256, JSON.stringify(rubric.criteria), rubric.max_score, userId, rubric.scoring_mode]);
    await db.commit();
    console.log(JSON.stringify({ imported: true, document_id: document.id, indexed_pages: document.pages.length, rubric: rubric.version }));
  } catch (error) { await db.rollback(); throw error; } finally { await db.end(); }
}
