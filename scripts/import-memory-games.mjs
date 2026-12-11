import './load-env.mjs';
import {createHash} from 'node:crypto';
import mysql from 'mysql2/promise';
import {databaseConfig} from '../lib/database-config.mjs';
import {preparePackage} from './import-flashcard-package.mjs';
import {clozeSeeds,huntSeeds} from './memory-game-curation.mjs';
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ');
const hash=s=>createHash('sha256').update(s).digest('hex');
const {cards}=await preparePackage();const byId=new Map(cards.map(c=>[c.externalId,c]));
const exercises=[];
for(const [kind,seeds] of [['cloze',clozeSeeds],['error_hunt',huntSeeds]])for(const [externalId,pageNumber,evidence,prompt,answer,wrong,explanation,aliases=[]] of seeds){
 const card=byId.get(externalId);const page=card?.source.pages.find(p=>p.page_number===pageNumber);
 if(!page||!normalize(page.body_text).includes(normalize(evidence)))throw Error(`evidence_missing:${externalId}:${pageNumber}:${evidence}`);
 if(wrong.length!==3||new Set([answer,...wrong].map(normalize)).size!==4)throw Error('invalid_choices');
 const h=hash(`memory:${kind}:${externalId}`);const id=`${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;
 const at=normalize(page.body_text).indexOf(normalize(evidence));
 exercises.push({id,cardId:card.id,pageId:page.id,kind,prompt,answer,aliases:[answer,...aliases],choices:[answer,...wrong],explanation,excerpt:normalize(page.body_text).slice(Math.max(0,at-150),at+500)});
}
if(process.argv.includes('--dry-run'))console.log(JSON.stringify({exercises:exercises.length,cloze:clozeSeeds.length,errorHunt:huntSeeds.length,sourcePagesChecked:true}));
else{const config=databaseConfig();const database=process.argv.find(a=>a.startsWith('--database='))?.slice(11);if(database){if(!['127.0.0.1','localhost'].includes(config.host)||!['tjspstudy','tjspstudy_e2e','tjspstudy_test'].includes(database))throw Error('invalid_database');config.database=database;}
 const db=await mysql.createConnection(config);try{await db.beginTransaction();for(const e of exercises)await db.query(`INSERT INTO memory_exercises(id,catalog_id,source_page_id,kind,prompt,answer,aliases_json,choices_json,explanation,source_excerpt) VALUES (?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE prompt=VALUES(prompt),answer=VALUES(answer),aliases_json=VALUES(aliases_json),choices_json=VALUES(choices_json),explanation=VALUES(explanation),source_excerpt=VALUES(source_excerpt),source_page_id=VALUES(source_page_id)`,[e.id,e.cardId,e.pageId,e.kind,e.prompt,e.answer,JSON.stringify(e.aliases),JSON.stringify(e.choices),e.explanation,e.excerpt]);await db.commit();console.log(JSON.stringify({imported:exercises.length,database:config.database}));}catch(e){await db.rollback();throw e;}finally{await db.end();}}
