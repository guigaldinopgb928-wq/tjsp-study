import './load-env.mjs';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { databaseConfig } from '../lib/database-config.mjs';
import { curatedCards, curationMethod, sourceHash } from './flashcard-curation.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const normalize = value => value.replace(/\s+/gu, ' ').trim();
function stableId(key) {
  const digest = hash(`flashcard:${curationMethod}:${key}`);
  return `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-a${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
}
export async function prepareCards() {
  const source = JSON.parse(await readFile(resolve(`data/private/materials/${sourceHash}.json`), 'utf8'));
  if (source.sha256 !== sourceHash || hash(await readFile(resolve(source.private_path))) !== sourceHash) throw new Error('Private PDF integrity mismatch');
  const cards = curatedCards.map((card, index) => {
    const page = source.pages.find(page => page.page_number === card.page);
    if (!page || hash(page.body_text) !== page.text_sha256 || !normalize(page.body_text).includes(normalize(card.evidence))) throw new Error(`Source evidence mismatch: ${card.key}`);
    return { ...card, id: stableId(card.key), sourcePage: page, order: index };
  });
  if (new Set(cards.map(card => card.id)).size !== cards.length) throw new Error('Duplicate card identity');
  return { source, cards };
}
export async function importCards(db, { source, cards }) {
  const [assets] = await db.query('SELECT sha256 FROM source_assets WHERE document_id=?', [source.id]);
  if (assets.length !== 1 || assets[0].sha256 !== sourceHash) throw new Error('Database source identity mismatch');
  await db.beginTransaction();
  try {
    for (const card of cards) {
      const [pages] = await db.query('SELECT document_id,page_number,text_sha256,body_text FROM source_pages WHERE id=?', [card.sourcePage.id]);
      if (pages.length !== 1 || pages[0].document_id !== source.id || Number(pages[0].page_number) !== card.page || pages[0].text_sha256 !== card.sourcePage.text_sha256 || hash(pages[0].body_text) !== card.sourcePage.text_sha256) throw new Error('Database page integrity mismatch');
      const [existing] = await db.query('SELECT curation_method FROM flashcard_catalog WHERE id=?', [card.id]);
      if (existing.some(row => row.curation_method !== curationMethod)) throw new Error('Unrelated card identity collision');
      await db.query(`INSERT INTO flashcard_catalog (id,subject,front_md,back_md,source_page_id,source_sha256,page_text_sha256,evidence_excerpt,curation_method,display_order,active)
        VALUES (?,?,?,?,?,?,?,?,?,?,1) ON DUPLICATE KEY UPDATE subject=VALUES(subject),front_md=VALUES(front_md),back_md=VALUES(back_md),source_page_id=VALUES(source_page_id),source_sha256=VALUES(source_sha256),page_text_sha256=VALUES(page_text_sha256),evidence_excerpt=VALUES(evidence_excerpt),display_order=VALUES(display_order),active=1`,
      [card.id, card.subject, card.front, card.back, card.sourcePage.id, sourceHash, card.sourcePage.text_sha256, card.evidence, curationMethod, card.order]);
    }
    await db.commit();
    return { cards: cards.length, subjects: [...new Set(cards.map(card => card.subject))] };
  } catch (error) { await db.rollback(); throw error; }
}
async function main() {
  const prepared = await prepareCards();
  if (process.argv.includes('--dry-run')) return console.log(JSON.stringify({ verifiedCards: prepared.cards.length, sourcePages: new Set(prepared.cards.map(card => card.page)).size }));
  const config = databaseConfig();
  const requested = process.argv.find(arg => arg.startsWith('--database='))?.slice(11);
  if (requested) {
    if (!['localhost', '127.0.0.1', '[::1]'].includes(config.host) || !['tjspstudy', 'tjspstudy_e2e'].includes(requested)) throw new Error('Database override limited to local study databases');
    config.database = requested;
  }
  const db = await mysql.createConnection(config);
  try { console.log(JSON.stringify({ ...(await importCards(db, prepared)), database: config.database })); }
  finally { await db.end(); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
