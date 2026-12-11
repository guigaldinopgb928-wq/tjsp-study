import './load-env.mjs';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import mysql from 'mysql2/promise';
import {databaseConfig} from '../lib/database-config.mjs';
import {readLocalStudyPages} from './evaluate-tutor-retrieval.mjs';

const manifest=JSON.parse(readFileSync(new URL('../data/curation/study-topics.json',import.meta.url),'utf8'));
const pages=new Map(readLocalStudyPages().map(p=>[p.id,p]));
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
const ids=new Set();
for(const topic of manifest.topics){
 const page=pages.get(topic.syllabusPageId);
 if(ids.has(topic.id)||!topic.id||topic.id.length>80||!topic.theme||!topic.subject)throw Error('invalid_topic:'+topic.id);
 ids.add(topic.id);
 if(!page||page.document_id!==manifest.edital.documentId||page.page_number!==topic.syllabusPage||!normalize(page.body_text).includes(normalize(topic.syllabusExcerpt)))throw Error('invalid_syllabus_evidence:'+topic.id);
 for(const source of topic.sources){const p=pages.get(source.pageId);if(!p||p.document_id!==source.documentId||p.page_number!==source.page||source.matchMethod!=='keyword_candidate')throw Error('invalid_related_source:'+topic.id);}
}
const legacy={FC0001:'pt-substantivos',FC0022:'pt-substantivos',FC0031:'pt-substantivos',FC0176:'pt-adjetivos',FC0177:'pt-regencia-verbal',FC0178:'pt-regencia-verbal',FC0343:'mat-porcentagem',FC0360:'mat-equacao-1',FC0368:'mat-media-simples',FC0434:'log-estruturas',FC0435:'log-estruturas',FC0436:'log-estruturas',FC0609:'penal-293-305',FC0613:'penal-293-305',FC0615:'penal-293-305',FC0740:'pp-394-497',FC0741:'pp-394-497',FC0765:'cf-direitos-sociais',FC0773:'cf-judiciario',FC0808:'adm-improbidade',FC0809:'adm-improbidade',FC0840:'pc-144-155',FC0841:'pc-144-155',FC0940:'ncgj-cap2',FC0943:'ncgj-cap11',FC0982:'pcd-1-13',FC0985:'pcd-1-13'};
if(process.argv.includes('--dry-run'))console.log(JSON.stringify({topics:ids.size,subjects:new Set(manifest.topics.map(t=>t.subject)).size,portuguese:manifest.topics.filter(t=>t.subject==='Português').length,evidenceChecked:true}));
else{
 const config=databaseConfig(),database=process.argv.find(a=>a.startsWith('--database='))?.slice(11);
 if(database){if(!['127.0.0.1','localhost'].includes(config.host)||!['tjspstudy','tjspstudy_e2e','tjspstudy_test'].includes(database))throw Error('invalid_database');config.database=database;}
 const db=await mysql.createConnection(config);
 try{await db.beginTransaction();
  for(const t of manifest.topics){
   await db.query(`INSERT INTO study_topics(id,subject,theme,parent_theme,syllabus_ref,syllabus_excerpt,syllabus_page_id,display_order) VALUES (?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE subject=VALUES(subject),theme=VALUES(theme),parent_theme=VALUES(parent_theme),syllabus_ref=VALUES(syllabus_ref),syllabus_excerpt=VALUES(syllabus_excerpt),syllabus_page_id=VALUES(syllabus_page_id),display_order=VALUES(display_order)`,[t.id,t.subject,t.theme,t.parentTheme,t.syllabusRef,t.syllabusExcerpt,t.syllabusPageId,t.displayOrder]);
   await db.query('DELETE FROM study_topic_sources WHERE topic_id=?',[t.id]);
   for(const s of t.sources)await db.query('INSERT IGNORE INTO study_topic_sources(topic_id,source_page_id,match_method) VALUES (?,?,?)',[t.id,s.pageId,s.matchMethod]);
  }
  for(const [externalId,topicId] of Object.entries(legacy))for(const kind of ['cloze','error_hunt']){
   const h=createHash('sha256').update(`memory:${kind}:${externalId}`).digest('hex'),id=`${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;
   await db.query('UPDATE memory_exercises SET topic_id=? WHERE id=?',[topicId,id]);
  }
  await db.commit();console.log(JSON.stringify({topics:ids.size,database:config.database}));
 }catch(error){await db.rollback();throw error;}finally{await db.end();}
}
