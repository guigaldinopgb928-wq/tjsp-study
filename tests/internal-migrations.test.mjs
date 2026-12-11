/* global structuredClone */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { databaseEngine, planMigrations, readMigrations, runMigrations, statements, splitTiDBAdditions } from '../scripts/internal-migrations.mjs';

const directory = fileURLToPath(new URL('../database/migrations/', import.meta.url));
const migrations = await readMigrations(directory);
const sequenceVersion = '0008_tutor_message_order.sql';
const createVersion = '0006_learning_modules.sql';

function fakeDatabase({ version = '8.0.11-TiDB-v8.5.2', columns = [], indexes, applied = [], failCreate } = {}) {
  const db = {
    queries: [], columns: structuredClone(columns), ledger: new Map(applied.map(item => [item.version, item.checksum])),
    indexes: indexes ?? [{ indexName: 'sequence_number', columnName: 'sequence_number', nonUnique: 0, position: 1 }],
    hasLedger: applied.length > 0, transactions: 0, rollbacks: 0, failCreate,
    async beginTransaction() { this.transactions += 1; },
    async commit() {},
    async rollback() { this.rollbacks += 1; },
    async query(sql, values = []) {
      this.queries.push({ sql, values });
      if (sql === 'SELECT VERSION() AS version') return [[{ version }]];
      if (sql.includes('FROM information_schema.TABLES')) return [this.hasLedger ? [{ TABLE_NAME: 'schema_migrations' }] : []];
      if (sql.includes('FROM information_schema.COLUMNS')) return [this.columns];
      if (sql.includes('FROM information_schema.STATISTICS')) return [this.indexes];
      if (sql.startsWith('SELECT version, checksum')) return [[...this.ledger].map(([version, checksum]) => ({ version, checksum }))];
      if (/CREATE TABLE IF NOT EXISTS schema_migrations/.test(sql)) this.hasLedger = true;
      if (this.failCreate && sql.includes(this.failCreate)) { this.failCreate = null; throw new Error('simulated interruption'); }
      if (/CREATE TABLE IF NOT EXISTS tutor_messages\s*\(/.test(sql) && !this.columns.length) {
        this.columns = [{ name: 'id' }];
        if (sql.includes('sequence_number BIGINT NOT NULL AUTO_INCREMENT UNIQUE')) this.columns.push(sequenceColumn());
      }
      if (/ALTER TABLE tutor_messages ADD COLUMN sequence_number/.test(sql)) {
        if (version.includes('TiDB')) throw new Error('TiDB does not support ADD AUTO_INCREMENT');
        this.columns.push(sequenceColumn());
      }
      if (sql.startsWith('INSERT INTO schema_migrations')) this.ledger.set(values[0], values[1]);
      return [{ affectedRows: 0 }];
    },
  };
  return db;
}
function sequenceColumn(overrides = {}) {
  return { name: 'sequence_number', columnType: 'bigint(20)', isNullable: 'NO', extra: 'auto_increment', ...overrides };
}
function writes(db) { return db.queries.filter(({ sql }) => !sql.startsWith('SELECT ')); }
const silent = () => {};

test('detects an explicit TiDB version and rejects unrecognized TiDB strings', () => {
  assert.equal(databaseEngine('8.0.11-TiDB-v8.5.2'), 'tidb');
  assert.equal(databaseEngine('5.7.25-TiDB-v7.5.0-serverless'), 'tidb');
  assert.equal(databaseEngine('11.4.5-MariaDB'), 'mysql');
  assert.equal(databaseEngine('8.0.42'), 'mysql');
  assert.throws(() => databaseEngine('8.0.11-TiDB-serverless'), /não reconhecido/);
  assert.throws(() => databaseEngine('TiDB-vNext'), /não reconhecido/);
  assert.throws(() => databaseEngine(undefined), /não informou/);
});

test('the TiDB plan preserves every original SQL and checksum and adapts only the tutor bootstrap', async () => {
  const before = structuredClone(migrations);
  const plan = planMigrations(migrations, 'tidb');
  assert.deepEqual(migrations, before);
  for (const migration of plan) {
    const original = await readFile(new URL(`../database/migrations/${migration.version}`, import.meta.url), 'utf8');
    assert.equal(migration.sql, original);
    assert.equal(migration.checksum, createHash('sha256').update(original).digest('hex'));
    if (![createVersion, sequenceVersion].includes(migration.version)) assert.deepEqual(migration.statements, statements(original).flatMap(splitTiDBAdditions));
  }
  const create = plan.find(item => item.version === createVersion);
  const actual = create.statements.find(sql => /CREATE TABLE IF NOT EXISTS tutor_messages/.test(sql));
  assert.match(actual, /CREATE TABLE IF NOT EXISTS tutor_messages\s*\(\s*sequence_number BIGINT NOT NULL AUTO_INCREMENT UNIQUE,/);
  assert.deepEqual(plan.find(item => item.version === sequenceVersion).statements, []);
  assert.equal(plan.filter(item => item.verifyTutorSequence).length, 2);
  assert.ok(plan.every(item => item.statements.every(sql => !/ALTER TABLE tutor_messages ADD COLUMN sequence_number/.test(sql))));
});

test('TiDB adds referenced columns before their indexes and foreign keys', () => {
  const plan = planMigrations(migrations, 'tidb');
  for (const version of ['0014_flashcards_catalog.sql', '0019_study_topics.sql']) {
    const changed = plan.find(item => item.version === version);
    const alters = changed.statements.filter(sql => sql.startsWith('ALTER TABLE'));
    assert.equal(alters.length, 3);
    assert.match(alters[0], /ADD COLUMN/);
    assert.match(alters[1], /ADD (UNIQUE KEY|INDEX)/);
    assert.match(alters[2], /ADD CONSTRAINT/);
  }
  assert.deepEqual(splitTiDBAdditions('ALTER TABLE other ADD COLUMN x INT'), ['ALTER TABLE other ADD COLUMN x INT']);
  const topicChanges = plan.find(item => item.version === '0017_flashcard_topics.sql').statements.filter(sql=>sql.startsWith('ALTER TABLE'));
  assert.equal(topicChanges.filter(sql=>sql.includes('ADD COLUMN')).length, 7);
  assert.equal(topicChanges.filter(sql=>sql.includes('ADD UNIQUE KEY')).length, 1);
  assert.ok(topicChanges.findIndex(sql=>sql.includes('ADD COLUMN package_id')) < topicChanges.findIndex(sql=>sql.includes('ADD UNIQUE KEY')));
});

test('MySQL and MariaDB retain the original migration statements', async () => {
  const plan = planMigrations(migrations, 'mysql');
  for (const migration of plan) assert.deepEqual(migration.statements, statements(migration.sql));
  const db = fakeDatabase({ version: '11.4.5-MariaDB' });
  assert.equal((await runMigrations(db, migrations, silent)).applied, migrations.length);
  assert.ok(db.queries.some(({ sql }) => /ALTER TABLE tutor_messages ADD COLUMN sequence_number/.test(sql)));
  assert.deepEqual([...db.ledger], migrations.map(item => [item.version, item.checksum]));
});

test('a fresh TiDB installs the sequence at CREATE and records the original migration ledger', async () => {
  const db = fakeDatabase();
  assert.deepEqual(await runMigrations(db, migrations, silent), { engine: 'tidb', applied: migrations.length, skipped: 0 });
  assert.deepEqual([...db.ledger], migrations.map(item => [item.version, item.checksum]));
  const record = db.queries.findIndex(({ sql, values }) => sql.startsWith('INSERT INTO schema_migrations') && values[0] === sequenceVersion);
  assert.ok(record > 0);
  assert.match(db.queries[record - 1].sql, /information_schema.STATISTICS/);
});

test('running again skips all recorded migrations without reapplying CREATE/ALTER statements', async () => {
  const db = fakeDatabase();
  await runMigrations(db, migrations, silent);
  db.queries = [];
  assert.deepEqual(await runMigrations(db, migrations, silent), { engine: 'tidb', applied: 0, skipped: migrations.length });
  assert.equal(writes(db).length, 1);
  assert.match(writes(db)[0].sql, /CREATE TABLE IF NOT EXISTS schema_migrations/);
});

test('an interruption after the adapted 0006 can resume and satisfy 0008', async () => {
  const db = fakeDatabase({ failCreate: 'CREATE TABLE IF NOT EXISTS login_limits' });
  await assert.rejects(runMigrations(db, migrations, silent), /simulated interruption/);
  assert.equal(db.ledger.get(createVersion), migrations.find(item => item.version === createVersion).checksum);
  assert.equal(db.ledger.has(sequenceVersion), false);
  const result = await runMigrations(db, migrations, silent);
  assert.ok(result.skipped > 0);
  assert.deepEqual([...db.ledger], migrations.map(item => [item.version, item.checksum]));
});

test('TiDB with the old tutor table is rejected before any writes', async () => {
  const db = fakeDatabase({ columns: [{ name: 'id' }] });
  await assert.rejects(runMigrations(db, migrations, silent), /TiDB parcialmente instalado/);
  assert.deepEqual(writes(db), []);
  assert.equal(db.transactions, 0);
});

test('TiDB rejects sequence columns missing auto increment, nullability, type, or individual uniqueness', async () => {
  const invalid = [
    { columns: [sequenceColumn({ extra: '' })] },
    { columns: [sequenceColumn({ isNullable: 'YES' })] },
    { columns: [sequenceColumn({ columnType: 'int(11)' })] },
    { columns: [sequenceColumn({ columnType: 'bigint unsigned' })] },
    { columns: [sequenceColumn()], indexes: [] },
    { columns: [sequenceColumn()], indexes: [{ indexName: 'sequence_number', columnName: 'sequence_number', nonUnique: 1, position: 1 }] },
    { columns: [sequenceColumn()], indexes: [{ indexName: 'composite', columnName: 'sequence_number', nonUnique: 0, position: 1 }, { indexName: 'composite', columnName: 'id', nonUnique: 0, position: 2 }] },
  ];
  for (const state of invalid) {
    const db = fakeDatabase(state);
    await assert.rejects(runMigrations(db, migrations, silent), /TiDB parcialmente instalado/);
    assert.deepEqual(writes(db), []);
  }
});

test('recorded tutor migration with a missing table is not silently accepted', async () => {
  const db = fakeDatabase({ applied: migrations.filter(item => item.version <= createVersion) });
  await assert.rejects(runMigrations(db, migrations, silent), /TiDB parcialmente instalado/);
  assert.deepEqual(writes(db), []);
});

test('a failed schema verification cannot mark the adapted migration as applied', async () => {
  const db = fakeDatabase({ indexes: [] });
  await assert.rejects(runMigrations(db, migrations, silent), /índice único individual/);
  assert.equal(db.ledger.has(createVersion), false);
  assert.equal(db.ledger.has(sequenceVersion), false);
  assert.equal(db.rollbacks, 1);
});

test('checksum mismatches fail before writes, including a later migration', async () => {
  const latest = migrations.at(-1);
  const db = fakeDatabase({ version: '11.4.5-MariaDB', applied: [{ ...latest, checksum: 'changed' }] });
  await assert.rejects(runMigrations(db, migrations, silent), /Migration já aplicada foi alterada/);
  assert.deepEqual(writes(db), []);
});

test('an unexpected original tutor migration refuses automatic TiDB adaptation', () => {
  const changed = migrations.map(item => item.version === sequenceVersion ? { ...item, sql: 'ALTER TABLE tutor_messages ADD COLUMN other INT;' } : item);
  assert.throws(() => planMigrations(changed, 'tidb'), /migrations do tutor mudaram/);
  assert.throws(() => planMigrations(migrations.filter(item => item.version !== createVersion), 'tidb'), /migrations do tutor mudaram/);
});
