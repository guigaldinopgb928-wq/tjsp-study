import './load-env.mjs';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import mysql from 'mysql2/promise';
import {databaseConfig} from '../lib/database-config.mjs';
import {sourceHash} from './flashcard-curation.mjs';
import {topicMemorySeeds} from './topic-memory-curation.mjs';
const hash=value=>createHash('sha256').update(value).digest('hex');
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
function stableId(key){const h=hash('topic-memory-v1:'+key);return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;}
export function prepareTopicMemory(){
 const source=JSON.parse(readFileSync(resolve(`data/private/materials/${sourceHash}.json`),'utf8'));
 if(hash(readFileSync(resolve(source.private_path)))!==sourceHash)throw Error('Source PDF integrity mismatch');
 const topics=new Map(JSON.parse(readFileSync('data/curation/study-topics.json','utf8')).topics.map(t=>[t.id,t]));
 const cards=topicMemorySeeds.map((seed,index)=>{
  const page=source.pages.find(p=>p.page_number===seed.page),topic=topics.get(seed.topicId);
  if(!topic||!page||hash(page.body_text)!==page.text_sha256||!normalize(page.body_text).includes(normalize(seed.evidence)))throw Error('evidence_missing:'+seed.topicId+':'+seed.page);
  if(seed.wrong.length!==3||new Set([seed.answer,...seed.wrong].map(normalize)).size!==4||seed.prompt.split('_____').length!==2)throw Error('Invalid exercise:'+seed.topicId);
  const id=stableId('card:'+seed.topicId);
  return {...seed,id,sourcePage:page,subject:topic.subject,theme:topic.theme,order:5000+index,exercises:[
   {id:stableId('cloze:'+seed.topicId),kind:'cloze',prompt:seed.prompt,answer:seed.answer,choices:[seed.answer,...seed.wrong]},
   {id:stableId('error_hunt:'+seed.topicId),kind:'error_hunt',prompt:`Corrija a afirmação: “${seed.prompt.replace('_____',seed.wrong[0])}”`,answer:`Trocar “${seed.wrong[0]}” por “${seed.answer}”.`,choices:[seed.answer,...seed.wrong].map(answer=>`Trocar “${seed.wrong[0]}” por “${answer}”.`)}
  ]};
 });
 if(new Set(cards.map(c=>c.id)).size!==cards.length)throw Error('Duplicate topic exercise');
 return {source,cards};
}
export async function importTopicMemory(db,{source,cards}){
 const [[asset]]=await db.query('SELECT sha256 FROM source_assets WHERE document_id=?',[source.id]);if(asset?.sha256!==sourceHash)throw Error('Database source mismatch');
 await db.beginTransaction();try{
  for(const card of cards){
   const [[p]]=await db.query('SELECT text_sha256,body_text FROM source_pages WHERE id=?',[card.sourcePage.id]);if(p?.text_sha256!==card.sourcePage.text_sha256||hash(p.body_text)!==p.text_sha256)throw Error('Database page mismatch');
   await db.query(`INSERT INTO flashcard_catalog(id,subject,theme,topic,front_md,back_md,source_page_id,source_sha256,page_text_sha256,evidence_excerpt,curation_method,display_order,review_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'revisado') ON DUPLICATE KEY UPDATE theme=VALUES(theme),topic=VALUES(topic),front_md=VALUES(front_md),back_md=VALUES(back_md),source_page_id=VALUES(source_page_id),page_text_sha256=VALUES(page_text_sha256),evidence_excerpt=VALUES(evidence_excerpt)`,[card.id,card.subject,card.theme,card.theme,card.prompt,`${card.answer}. ${card.explanation}`,card.sourcePage.id,sourceHash,card.sourcePage.text_sha256,card.evidence,'topic_memory_v1',card.order]);
   for(const e of card.exercises)await db.query(`INSERT INTO memory_exercises(id,catalog_id,source_page_id,topic_id,kind,prompt,answer,aliases_json,choices_json,explanation,source_excerpt) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE prompt=VALUES(prompt),answer=VALUES(answer),aliases_json=VALUES(aliases_json),choices_json=VALUES(choices_json),explanation=VALUES(explanation),topic_id=VALUES(topic_id),source_excerpt=VALUES(source_excerpt)`,[e.id,card.id,card.sourcePage.id,card.topicId,e.kind,e.prompt,e.answer,JSON.stringify([e.answer]),JSON.stringify(e.choices),card.explanation,card.evidence]);
  }
  await db.commit();return{cards:cards.length,exercises:cards.length*2};
 }catch(error){await db.rollback();throw error;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const prepared=prepareTopicMemory();
 if(process.argv.includes('--dry-run'))console.log(JSON.stringify({cards:prepared.cards.length,exercises:prepared.cards.length*2,evidenceChecked:true}));
 else{const config=databaseConfig(),database=process.argv.find(a=>a.startsWith('--database='))?.slice(11);if(database){if(!['localhost','127.0.0.1'].includes(config.host)||!['tjspstudy','tjspstudy_e2e'].includes(database))throw Error('invalid_database');config.database=database;}
 const db=await mysql.createConnection(config);try{console.log(JSON.stringify(await importTopicMemory(db,prepared)));}finally{await db.end();}}
}
