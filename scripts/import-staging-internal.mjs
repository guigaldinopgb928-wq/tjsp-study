import "./load-env.mjs";
import { databaseConfig } from "../lib/database-config.mjs";
import { createHash, randomUUID } from "node:crypto";
import { readFile, readdir, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import mysql from "mysql2/promise";


async function walk(dir) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) result.push(...await walk(path));
    else result.push(path);
  }
  return result;
}

function kind(path) {
  if (path.endsWith(".jsonl") || path.endsWith(".json")) return "dados";
  if (path.endsWith(".csv") || path.endsWith(".tsv")) return "catalogo";
  if (path.endsWith(".txt")) return "texto";
  if (path.endsWith(".pdf")) return "pdf";
  return "outro";
}

const root = join(process.cwd(), "data/incoming");
const candidatePath = join(root, "TJSP_MANUS_TEXTO/QUESTOES_CANDIDATAS_ESTRUTURADAS.jsonl");
const connection = await mysql.createConnection(databaseConfig());
const fileIds = new Map();
try {
  for (const absolutePath of (await walk(root)).sort()) {
    const buffer = await readFile(absolutePath);
    const relativePath = relative(process.cwd(), absolutePath).replaceAll("\\", "/");
    const digest = createHash("sha256").update(buffer).digest("hex");
    const info = await stat(absolutePath);
    const [existing] = await connection.query("SELECT id, sha256 FROM staged_files WHERE relative_path = ? LIMIT 1", [relativePath]);
    const id = existing[0]?.id ?? randomUUID();
    await connection.query(`INSERT INTO staged_files (id, relative_path, filename, source_kind, sha256, size_bytes, content) VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE filename = VALUES(filename), source_kind = VALUES(source_kind), sha256 = VALUES(sha256), size_bytes = VALUES(size_bytes), content = VALUES(content), imported_at = CURRENT_TIMESTAMP(3)`, [id, relativePath, relativePath.split("/").at(-1), kind(relativePath), digest, info.size, buffer.toString("utf8")]);
    fileIds.set(relativePath, id);
  }

  const lines = (await readFile(candidatePath, "utf8")).split(/\r?\n/).filter(Boolean);
  let imported = 0;
  for (const line of lines) {
    const payload = JSON.parse(line);
    const sourceFileId = fileIds.get(relative(process.cwd(), candidatePath).replaceAll("\\", "/"));
    const naturalKey = [sourceFileId, payload.ano ?? null, payload.numero ?? null, payload.versao_provavel ?? null];
    const [existingCandidate] = await connection.query("SELECT id FROM staging_question_candidates WHERE source_file_id = ? AND source_year <=> ? AND question_number <=> ? AND booklet_version <=> ? LIMIT 1", naturalKey);
    const values = [sourceFileId, payload.ano ?? null, payload.numero ?? null, payload.versao_provavel ?? null, payload.pagina_pdf ?? null, payload.coluna ?? null, payload.segmento_bruto ?? "", JSON.stringify(payload.alternativas_visiveis ?? {}), payload.gabarito ?? null, payload.requer_validacao === true ? 1 : 0, JSON.stringify(payload)];
    if (existingCandidate[0]?.id) {
      await connection.query(`UPDATE staging_question_candidates SET page_pdf = ?, source_column = ?, raw_segment = ?, visible_options = ?, candidate_answer = ?, requires_validation = ?, raw_payload = ?, imported_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [...values.slice(4), existingCandidate[0].id]);
    } else {
      await connection.query(`INSERT INTO staging_question_candidates (id, source_file_id, source_year, question_number, booklet_version, page_pdf, source_column, raw_segment, visible_options, candidate_answer, requires_validation, raw_payload) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [randomUUID(), ...values]);
    }
    imported += 1;
  }
  console.log(JSON.stringify({ staged_files: fileIds.size, candidate_questions: imported }));
} finally {
  await connection.end();
}
