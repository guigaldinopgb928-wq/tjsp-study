import './load-env.mjs';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { databaseConfig } from '../lib/database-config.mjs';

const manifest = JSON.parse(await readFile(new URL('../data/curation/neaf-lessons.json', import.meta.url), 'utf8'));
const review = JSON.parse(await readFile(new URL('../data/curation/received-lessons-review.json', import.meta.url), 'utf8'));
// Preserve the supplied catalog and stable IDs; apply the dated review separately.
const originalText = await readFile(new URL('../data/incoming/TJSP_MANUS_TEXTO/PROFESSORES_E_AULAS_INICIAIS.csv', import.meta.url), 'utf8');
const originalRows = originalText.trim().split(/\r?\n/u).slice(1).map(line => line.split(';'));
if (originalRows.some(row => row.length !== 5)) throw new Error('Formato do catálogo original alterado');
const reviewed = new Map(review.records.map(record => [record.original.url, record]));
if (reviewed.size !== originalRows.length || reviewed.size !== review.records.length) throw new Error('A revisão deve cobrir todos os registros originais sem duplicações');
const reviewKinds = { verificado_link: 'video', verificado_canal: 'channel', verificado_playlist: 'playlist', verificado_material: 'intro', indisponivel: 'video', restrito: 'video', incompleto: 'video' };
for (const [discipline, professor, title, url] of originalRows) {
  const row = reviewed.get(url);
  if (!row || row.original.discipline !== discipline || row.original.professor !== professor || row.original.title !== title) throw new Error('Revisão não corresponde ao registro original');
  if (!reviewKinds[row.status] || reviewKinds[row.status] !== row.resourceKind || !/^\d{4}-\d{2}-\d{2}$/.test(row.reviewedAt) || !row.reviewNote || row.reviewNote.length > 1000 || row.evidence.sourceUrl !== url || !row.evidence.checkedAt.startsWith(row.reviewedAt)) throw new Error('Revisão sem classificação ou evidência válida');
  const destination = new URL(row.url);
  if (destination.protocol !== 'https:' || !['www.youtube.com', 'youtu.be'].includes(destination.hostname) || destination.username || destination.password || destination.port) throw new Error('Destino externo inválido na revisão');
  if (['verificado_link', 'verificado_material'].includes(row.status) && (row.evidence.playabilityStatus !== 'OK' || !Number.isSafeInteger(row.durationSeconds) || row.durationSeconds <= 0)) throw new Error('Vídeo público sem duração e acesso confirmados');
}
const originalSlugs = { 'Português Básico': 'portugues', 'Português Avançado': 'portugues', 'Matemática': 'matematica', 'Raciocínio Lógico': 'raciocinio_logico', 'Direito Penal': 'direito_penal', 'Direito Processual Penal': 'direito_processual_penal', 'Direito Processual Civil': 'direito_processual_civil', 'Direito Constitucional': 'direito_constitucional', 'Direito Administrativo': 'direito_administrativo', 'Normas da Corregedoria': 'normas_corregedoria', 'Pessoa com Deficiência': 'direito_pessoas_deficiencia', 'Informática': 'informatica', 'Redação': 'redacao' };
const config = databaseConfig();
const database = process.argv.find(arg => arg.startsWith('--database='))?.split('=')[1];
if (database && !['tjspstudy', 'tjspstudy_e2e', 'tjspstudy_test'].includes(database)) throw new Error('Database não permitida');
if (database) config.database = database;
const db = await mysql.createConnection(config);
const stableId = (url) => {
  const h = createHash('sha256').update(`verified-lesson:${url}`).digest('hex');
  return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;
};
try {
  const [disciplines] = await db.query('SELECT id,slug FROM disciplines');
  const ids = new Map(disciplines.map(row => [row.slug, row.id]));
  const seen = new Set();
  for (const lesson of manifest.lessons) {
    const url = new URL(lesson.url);
    if (url.protocol !== 'https:' || url.hostname !== 'www.youtube.com' || url.pathname !== '/watch' || !/^[\w-]{11}$/.test(lesson.videoId) || url.searchParams.get('v') !== lesson.videoId || seen.has(lesson.url)) throw new Error('Link inválido ou duplicado');
    seen.add(lesson.url);
    if (lesson.durationSeconds != null && (!Number.isSafeInteger(lesson.durationSeconds) || lesson.durationSeconds <= 0 || lesson.recordingStatus !== 'recorded' || !lesson.metadataVerifiedAt || !lesson.metadataSourceUrl)) throw new Error('Duração sem evidência de gravação conferida');
    if (lesson.disciplineSlug && !ids.has(lesson.disciplineSlug)) throw new Error(`Disciplina ausente: ${lesson.disciplineSlug}`);
  }
  await db.beginTransaction();
  for (const [discipline, professor, title, url] of originalRows) {
    await db.query(`INSERT IGNORE INTO teacher_resources (id,discipline_id,professor,title,url,free_access,verification_status,recommended_order) VALUES (?,?,?,?,?,1,'nao_verificado',100)`,
      [stableId(`received:${url}`), ids.get(originalSlugs[discipline]) ?? null, professor, `${discipline}: ${title}`, url]);
    const row = reviewed.get(url);
    await db.query(`UPDATE teacher_resources SET title=?,professor=?,url=?,verification_status=?,resource_kind=?,review_note=?,reviewed_at=?,duration_seconds=?,free_access=? WHERE id=?`,
      [row.title, row.professor, row.url, row.status, row.resourceKind, row.reviewNote, row.reviewedAt, row.durationSeconds,
        ['verificado_link', 'verificado_canal', 'verificado_playlist', 'verificado_material'].includes(row.status) ? 1 : 0, stableId(`received:${url}`)]);
  }
  for (const lesson of manifest.lessons) {
    await db.query(`INSERT INTO teacher_resources (id,discipline_id,professor,title,url,free_access,verification_status,recommended_order,duration_seconds)
      VALUES (?,?,?,?,?,1,'verificado_link',?,?)
      ON DUPLICATE KEY UPDATE discipline_id=VALUES(discipline_id),professor=VALUES(professor),title=VALUES(title),url=VALUES(url),free_access=1,verification_status='verificado_link',recommended_order=VALUES(recommended_order),duration_seconds=VALUES(duration_seconds)`,
    [stableId(lesson.url), lesson.disciplineSlug ? ids.get(lesson.disciplineSlug) : null, lesson.professor, lesson.title, lesson.url, lesson.recommendedOrder, lesson.durationSeconds ?? null]);
  }
  await db.commit();
  const [counts] = await db.query('SELECT verification_status,COUNT(*) AS count FROM teacher_resources GROUP BY verification_status');
  console.log(JSON.stringify({ imported: manifest.lessons.length, verifiedAt: manifest.verifiedAt, reviewed: reviewed.size, reviewedAt: review.reviewedAt, records: counts }));
} catch (error) {
  await db.rollback();
  throw error;
} finally { await db.end(); }
