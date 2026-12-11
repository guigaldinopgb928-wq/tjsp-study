import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const tutorCreateVersion = '0006_learning_modules.sql';
const tutorSequenceVersion = '0008_tutor_message_order.sql';
const sequenceDefinition = 'sequence_number BIGINT NOT NULL AUTO_INCREMENT UNIQUE';
const ledgerSql = 'CREATE TABLE IF NOT EXISTS schema_migrations (version VARCHAR(120) NOT NULL PRIMARY KEY, checksum CHAR(64) NOT NULL, applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3))';

export function statements(sql) {
  return sql.split(/;\s*(?:\r?\n|$)/g).map(part => part.trim()).filter(Boolean);
}

export async function readMigrations(directory) {
  const names = (await readdir(directory)).filter(name => name.endsWith('.sql')).sort();
  return Promise.all(names.map(async version => {
    const sql = await readFile(join(directory, version), 'utf8');
    return { version, sql, checksum: createHash('sha256').update(sql).digest('hex') };
  }));
}

export function databaseEngine(version) {
  if (typeof version !== 'string' || !version.trim()) throw new Error('O banco não informou sua versão.');
  if (/(?:^|-)TiDB-v\d+\.\d+\.\d+(?:[-+]|$)/.test(version)) return 'tidb';
  // Never silently run the incompatible ALTER against an unfamiliar TiDB version string.
  if (/tidb/i.test(version)) throw new Error('Formato de versão TiDB não reconhecido; nenhuma migration foi executada.');
  return 'mysql';
}

export function planMigrations(migrations, engine) {
  if (!['mysql', 'tidb'].includes(engine)) throw new Error('Engine de migração não reconhecida.');
  const plan = migrations.map(migration => ({ ...migration, statements: statements(migration.sql), verifyTutorSequence: false }));
  if (engine !== 'tidb') return plan;
  const create = plan.find(migration => migration.version === tutorCreateVersion);
  const sequence = plan.find(migration => migration.version === tutorSequenceVersion);
  const originalAlter = sequence?.sql.replace(/^\s*--.*$/gm, '').trim().replace(/;$/, '');
  if (!create || originalAlter !== `ALTER TABLE tutor_messages ADD COLUMN ${sequenceDefinition}`) {
    throw new Error('As migrations do tutor mudaram; revise a instalação inicial TiDB.');
  }
  const header = /CREATE TABLE IF NOT EXISTS tutor_messages\s*\(/g;
  if ([...create.sql.matchAll(header)].length !== 1 || /\bsequence_number\b/.test(create.sql)) {
    throw new Error('CREATE TABLE do tutor inesperado; nenhuma adaptação TiDB foi aplicada.');
  }
  // TiDB cannot ADD a new AUTO_INCREMENT column. Install its final definition at CREATE time.
  // Keep the source SQL/checksum untouched; migration 0008 verifies the equivalent final schema.
  create.statements = statements(create.sql.replace(header, match => `${match}\n  ${sequenceDefinition},`));
  create.verifyTutorSequence = true;
  sequence.statements = [];
  sequence.verifyTutorSequence = true;
  // TiDB resolves a FOREIGN KEY against the schema before this multi-action ALTER.
  // Add the column first, then its index and FK. Original migration bytes stay intact.
  for (const migration of plan) {
    migration.statements = migration.statements.flatMap(sql => splitTiDBAdditions(sql));
  }
  return plan;
}

export function splitTiDBAdditions(sql) {
  const match = /^(ALTER TABLE [a-z_]+)\s+(ADD COLUMN [\s\S]+)$/.exec(sql);
  if (!match) return [sql];
  const additions = match[2].split(/,\s*(?=ADD (?:COLUMN|UNIQUE KEY|INDEX|CONSTRAINT) )/);
  if (additions.length === 1) return [sql];
  return additions.map(addition => `${match[1]} ${addition}`);
}

async function tutorSequenceState(connection) {
  const [columns] = await connection.query("SELECT COLUMN_NAME AS name, COLUMN_TYPE AS columnType, IS_NULLABLE AS isNullable, EXTRA AS extra FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tutor_messages'");
  if (!columns.length) return { exists: false, valid: false };
  const column = columns.find(item => item.name === 'sequence_number');
  if (!column || !/^bigint(?:\(\d+\))?$/i.test(column.columnType) || column.isNullable !== 'NO' || !/\bauto_increment\b/i.test(column.extra)) return { exists: true, valid: false };
  const [indexes] = await connection.query("SELECT INDEX_NAME AS indexName, COLUMN_NAME AS columnName, NON_UNIQUE AS nonUnique, SEQ_IN_INDEX AS position FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tutor_messages'");
  const grouped = new Map();
  for (const index of indexes) {
    if (!grouped.has(index.indexName)) grouped.set(index.indexName, []);
    grouped.get(index.indexName).push(index);
  }
  const unique = [...grouped.values()].some(parts => parts.length === 1 && parts[0].columnName === 'sequence_number' && Number(parts[0].nonUnique) === 0 && Number(parts[0].position) === 1);
  return { exists: true, valid: unique };
}

async function assertTutorSequence(connection) {
  if (!(await tutorSequenceState(connection)).valid) {
    throw new Error('TiDB: tutor_messages precisa de sequence_number BIGINT NOT NULL AUTO_INCREMENT com índice único individual. Nenhum checksum do tutor foi registrado nesta etapa.');
  }
}

export async function runMigrations(connection, migrations, log = console.log) {
  const [[server]] = await connection.query('SELECT VERSION() AS version');
  const engine = databaseEngine(server?.version);
  const plan = planMigrations(migrations, engine);
  const [ledger] = await connection.query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'schema_migrations'");
  const [applied] = ledger.length ? await connection.query('SELECT version, checksum FROM schema_migrations ORDER BY version') : [[]];
  const known = new Map(applied.map(row => [row.version, row.checksum]));
  for (const migration of plan) {
    if (known.has(migration.version) && known.get(migration.version) !== migration.checksum) {
      throw new Error(`Migration já aplicada foi alterada: ${migration.version}`);
    }
  }
  if (engine === 'tidb') {
    const state = await tutorSequenceState(connection);
    if ((state.exists && !state.valid) || (!state.exists && (known.has(tutorCreateVersion) || known.has(tutorSequenceVersion)))) {
      throw new Error('TiDB parcialmente instalado: o esquema do tutor não corresponde à sequência exigida. Use um banco vazio para a instalação inicial ou faça uma migração explícita dos dados existentes. Nenhuma alteração foi executada.');
    }
  }
  await connection.query(ledgerSql);
  let count = 0;
  for (const migration of plan) {
    if (known.has(migration.version)) { log(`already applied ${migration.version}`); continue; }
    log(`applying ${migration.version}${engine === 'tidb' && migration.verifyTutorSequence ? ' (TiDB bootstrap)' : ''}`);
    await connection.beginTransaction();
    try {
      // DDL implicitly commits on MySQL/TiDB; rollback does not undo a partial CREATE/ALTER.
      for (const sql of migration.statements) await connection.query(sql);
      if (migration.verifyTutorSequence) await assertTutorSequence(connection);
      await connection.query('INSERT INTO schema_migrations (version, checksum) VALUES (?, ?)', [migration.version, migration.checksum]);
      await connection.commit();
      count += 1;
    } catch (error) {
      await connection.rollback();
      throw error;
    }
  }
  return { engine, applied: count, skipped: plan.length - count };
}
