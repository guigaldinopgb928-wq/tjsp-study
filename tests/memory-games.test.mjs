import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
import mysql from 'mysql2/promise';
import {databaseConfig} from '../lib/database-config.mjs';
import {preparePackage,portugueseTheme} from '../scripts/import-flashcard-package.mjs';
import {prepareTopicMemory} from '../scripts/import-topic-memory.mjs';
const require=createRequire(import.meta.url);
function load(relative,mocks={}){const source=readFileSync(new URL(relative,import.meta.url),'utf8');const out={exports:{}};new Function('require','module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id=>mocks[id]??require(id),out,out.exports);return out.exports;}
class LearningError extends Error{constructor(code,message,status){super(message);this.code=code;this.status=status;}}
const support={LearningError,parseJson:(x,f)=>typeof x==='string'?JSON.parse(x):x??f};
const games=load('../lib/server/memory-games.ts',{'@/lib/server/learning-support':support,'@/lib/flashcard-schedule':load('../lib/flashcard-schedule.ts')});
test('novos desafios preservam evidência, identidades e alternativas únicas',()=>{
 const {cards}=prepareTopicMemory();assert.equal(cards.length,39);
 assert.equal(new Set(cards.flatMap(c=>c.exercises.map(e=>e.id))).size,78);
 for(const card of cards){assert.ok(card.sourcePage.text_sha256);for(const e of card.exercises){assert.equal(new Set(e.choices).size,4);assert.ok(e.choices.includes(e.answer));}}
});
test('pacote preserva 4000 identidades e agrupa Português por temas com fontes existentes',async()=>{
 const {cards}=await preparePackage();assert.equal(cards.length,4000);assert.equal(new Set(cards.map(c=>c.id)).size,4000);
 assert.equal(cards.filter(c=>c.subject==='Português').length,814);assert.equal(new Set(cards.filter(c=>c.subject==='Português').map(c=>c.theme)).size,16);
 assert.equal(portugueseTheme('Vírgula para separar vocativo',81),'Pontuação');assert.equal(portugueseTheme('Casos especiais de crase',64),'Crase');
 for(const card of cards){assert.ok(card.source.sha256);assert.ok(card.page.id);assert.ok(card.front&&card.back);}
});
test('correção de lacunas tolera acentos e espaços mas não respostas parciais ou números diferentes',()=>{
 assert.equal(games.checkMemoryAnswer('  EXTRAORDINARIA. ',['extraordinária']),true);
 assert.equal(games.checkMemoryAnswer('6º',['6','6º']),true);
 for(const answer of ['','2','25','resposta 6','0,6'])assert.equal(games.checkMemoryAnswer(answer,['6']),false);
});
test('estado público da partida não expõe gabarito, aliases, explicação ou baralho futuro',()=>{
 const row={id:'run',mode:'survival',status:'active',position:0,lives:3,correct_count:0,streak:0,best_streak:0,last_result_json:null,deck_json:JSON.stringify([{id:'ex',subject:'Português',theme:'Morfologia',prompt:'Pergunta',choices:['A','B','C','D'],answer:'A',aliases:['A'],explanation:'segredo',catalogId:'card'}])};
 const data=games.publicMemorySession(row);assert.deepEqual(Object.keys(data.question).sort(),['choices','id','prompt','subject','theme']);assert.ok(!JSON.stringify(data).includes('segredo'));assert.ok(!('deck_json' in data));
 assert.equal(games.publicMemorySession({...row,mode:'cloze'}).question.choices.length,0);
 assert.equal(games.publicMemorySession({...row,status:'finished'}).question,null);
});
test('MySQL: três vidas, retomada, idempotência, recorde e revisão automática isolados por usuário',{skip:process.env.MEMORY_MYSQL_TEST!=='1'},async()=>{
 const config=databaseConfig();assert.ok(['127.0.0.1','localhost'].includes(config.host));const db=mysql.createPool({...config,database:'tjspstudy_e2e',connectionLimit:5});const user=randomUUID(),other=randomUUID();
 try{
 await db.query("INSERT INTO profiles(id,email,display_name) VALUES (?,?,'Memory test'),(?,?,'Other')",[user,user+'@example.test',other,other+'@example.test']);
 let session=await games.startMemorySession(db,user,{mode:'survival'});assert.equal(session.lives,3);assert.ok(session.total>=42);
 await assert.rejects(games.getMemorySession(db,other,session.id),{status:404});
 const response=await Promise.all([games.answerMemorySession(db,user,{sessionId:session.id,position:0,answer:'wrong'}),games.answerMemorySession(db,user,{sessionId:session.id,position:0,answer:'wrong'})]);
 assert.equal(response.filter(r=>r.idempotent).length,1);session=response[0].session;assert.equal(session.lives,2);assert.equal(session.position,1);
 assert.equal((await games.memoryMistakes(db,user)).length,1);assert.equal((await games.memoryMistakes(db,other)).length,0);
 const [[review]]=await db.query('SELECT COUNT(*) AS total FROM flashcard_reviews WHERE user_id=?',[user]);assert.equal(Number(review.total),1);
 session=(await games.answerMemorySession(db,user,{sessionId:session.id,position:1,answer:'wrong'})).session;
 session=(await games.answerMemorySession(db,user,{sessionId:session.id,position:2,answer:'wrong'})).session;
 assert.equal(session.lives,0);assert.equal(session.status,'finished');assert.equal(session.question,null);
 await assert.rejects(games.answerMemorySession(db,user,{sessionId:session.id,position:3,answer:'wrong'}),{status:409});
 const resumed=await games.getMemorySession(db,user,session.id);assert.deepEqual(resumed,session);
 session=await games.startMemorySession(db,user,{mode:'cloze',subject:'Matemática'});assert.equal(session.question.choices.length,0);
 const [[exercise]]=await db.query('SELECT answer FROM memory_exercises WHERE id=?',[session.question.id]);
 const correct=await games.answerMemorySession(db,user,{sessionId:session.id,position:0,answer:exercise.answer});assert.equal(correct.feedback.correct,true);assert.equal(correct.session.streak,1);
 const hunt=await games.startMemorySession(db,user,{mode:'error_hunt'});assert.equal(hunt.question.choices.length,4);
 assert.equal((await games.getMemorySession(db,user,session.id)).status,'finished');
 const pending=(await games.memoryMistakes(db,user)).length;
 const revision=await games.startMemorySession(db,user,{mode:'survival',reviewOnly:true});assert.equal(revision.total,pending);
 const [[key]]=await db.query('SELECT answer FROM memory_exercises WHERE id=?',[revision.question.id]);
 await games.answerMemorySession(db,user,{sessionId:revision.id,position:0,answer:key.answer});assert.equal((await games.memoryMistakes(db,user)).length,pending-1);
 const [[queue]]=await db.query('SELECT COUNT(*) AS total FROM error_queue WHERE user_id=?',[user]);assert.equal(Number(queue.total),0);
 const stats=await games.memoryOverview(db,user);assert.equal(Number(stats.stats.bestStreak),1);
 assert.equal(stats.topics.length,125);assert.equal(stats.topics.filter(t=>t.subject==='Português').length,27);
 assert.ok(stats.topics.filter(t=>t.subject==='Português').every(t=>Number(t.clozeCount)>0&&Number(t.huntCount)>0));
 assert.ok(stats.topics.some(t=>Number(t.clozeCount)+Number(t.huntCount)===0));
 const topic=await games.startMemorySession(db,user,{mode:'survival',topicId:'pt-substantivos'});assert.equal(topic.question.theme,'Substantivos');
 await assert.rejects(games.startMemorySession(db,user,{mode:'survival',topicId:'inexistent'}),{status:422});
 await assert.rejects(games.startMemorySession(db,user,{mode:'survival',theme:'inexistent'}),{status:422});
 }finally{await db.query('DELETE FROM profiles WHERE id IN (?,?)',[user,other]);await db.end();}
});
