import './load-env.mjs';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import mysql from 'mysql2/promise';
import {databaseConfig} from '../lib/database-config.mjs';
export const packageId='tjsp-4000-v1';
const hashes={'Apostila Básicas':'032c7788be7f1319510145dfd1038e1a31ea0badc4ce35282d77007876047781','Apostila Específicas':'c2389d56d1a555d1eff0746391a988cabeb97d126a6c76ea1d3e1a19e1a9b428'};
const hash=value=>createHash('sha256').update(value).digest('hex');
export function cardId(key){const h=hash(`${packageId}:${key}`);return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;}
export function portugueseTheme(topic,page){
 const text=topic.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 for(const [pattern,label] of [[/crase/,'Crase'],[/virgula|pontuacao|aposto|vocativo/,'Pontuação'],[/concordancia|verbo ser|horas/,'Concordância'],[/regencia|preferir/,'Regência'],[/interpretacao|linguagem|texto/,'Interpretação de texto'],[/substantiv/,'Substantivos'],[/adjetiv/,'Adjetivos'],[/pronome|pronominal/,'Pronomes'],[/adverb/,'Advérbios'],[/prepos/,'Preposições'],[/conjun/,'Conjunções'],[/numeral/,'Numerais'],[/artigo/,'Artigos'],[/verbo|verbal|voz passiva|participio/,'Verbos'],[/sintat|sujeito|predic|objeto|complemento/,'Análise sintática'],[/hifen|ortograf|acent/,'Ortografia e acentuação'],[/morfolog/,'Morfologia']]) if(pattern.test(text))return label;
 if(page>=92)return 'Interpretação de texto'; if(page>=80)return 'Pontuação'; if(page>=69)return 'Concordância'; if(page>=63)return 'Crase'; if(page>=59)return 'Regência'; if(page>=48)return 'Análise sintática';
 return 'Morfologia e uso das palavras';
}
export async function preparePackage(){
 const manifest=JSON.parse(await readFile(resolve('data/private/flashcards/received-4000.json'),'utf8'));
 if(manifest.version!==packageId||manifest.cards.length!==4000)throw Error('invalid_package');
 const sources=new Map();
 for(const [name,digest] of Object.entries(hashes)){const doc=JSON.parse(await readFile(resolve(`data/private/materials/${digest}.json`),'utf8'));if(doc.sha256!==digest||hash(await readFile(resolve(doc.private_path)))!==digest)throw Error('source_integrity');sources.set(name,doc);}
 const seen=new Set();
 const cards=manifest.cards.map((row,index)=>{
  if(!/^FC\d{4}$/.test(row.id)||seen.has(row.id)||!row.frente.trim()||!row.verso.trim())throw Error('invalid_card');seen.add(row.id);
  const source=sources.get(row.apostila);const page=source?.pages.find(p=>p.page_number===Number(row.pagina));
  if(!page||hash(page.body_text)!==page.text_sha256)throw Error(`invalid_page:${row.id}`);
  const portuguese=row.disciplina.startsWith('Português');const topic=row.assunto.trim().replace(/\s+/gu,' ').toLocaleLowerCase('pt-BR');
  return {id:cardId(row.id),externalId:row.id,subject:portuguese?'Português':row.disciplina,topic,theme:portuguese?portugueseTheme(topic,Number(row.pagina)):topic.slice(0,120),coursePart:row.disciplina,front:row.frente,back:row.verso,type:row.tipo,evidence:row.trecho_fonte,source,page,order:index+100};
 });return {manifest,cards};
}
export async function importPackage(db,prepared){
 await db.beginTransaction();try{
  for(const c of prepared.cards){
   await db.query(`INSERT INTO flashcard_catalog (id,subject,front_md,back_md,source_page_id,source_sha256,page_text_sha256,evidence_excerpt,curation_method,display_order,topic,theme,course_part,card_type,review_status,package_id,external_id)
    VALUES (?,?,?,?,?,?,?,?,'received_package_v1',?,?,?,?,?,'recebido',?,?) ON DUPLICATE KEY UPDATE subject=VALUES(subject),topic=VALUES(topic),theme=VALUES(theme),course_part=VALUES(course_part),card_type=VALUES(card_type)`,
    [c.id,c.subject,c.front,c.back,c.page.id,c.source.sha256,c.page.text_sha256,c.evidence,c.order,c.topic,c.theme,c.coursePart,c.type,packageId,c.externalId]);
  }
  await db.commit();return {imported:prepared.cards.length,portuguese:prepared.cards.filter(c=>c.subject==='Português').length,themes:new Set(prepared.cards.filter(c=>c.subject==='Português').map(c=>c.theme)).size};
 }catch(e){await db.rollback();throw e;}
}
async function main(){const prepared=await preparePackage();if(process.argv.includes('--dry-run'))return console.log(JSON.stringify({cards:prepared.cards.length,validSourcePages:true,packageSha256:prepared.manifest.archive_sha256}));
 const config=databaseConfig();const database=process.argv.find(a=>a.startsWith('--database='))?.slice(11);if(database){if(!['127.0.0.1','localhost'].includes(config.host)||!['tjspstudy','tjspstudy_e2e','tjspstudy_test'].includes(database))throw Error('invalid_database');config.database=database;}
 const db=await mysql.createConnection(config);try{console.log(JSON.stringify(await importPackage(db,prepared)));}finally{await db.end();}}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
