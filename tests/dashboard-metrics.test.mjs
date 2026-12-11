import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import ts from 'typescript';
import mysql from 'mysql2/promise';
import {databaseConfig} from '../lib/database-config.mjs';
function load(file,mocks={}){const out={exports:{}};new Function('require','module','exports',ts.transpileModule(readFileSync(new URL(file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id=>{if(id in mocks)return mocks[id];throw Error('Unexpected import '+id);},out,out.exports);return out.exports;}
test('painel conta confirmações antes de finalizar e soma o diário sem duplicar duração de provas',{skip:!process.env.MYSQL_TEST_URL},async()=>{
 const config=databaseConfig(process.env.MYSQL_TEST_URL);assert.equal(config.database,'tjspstudy_test');assert.equal(config.host,'127.0.0.1');
 const db=await mysql.createConnection(config),owner=randomUUID(),other=randomUUID(),exam=randomUUID(),a=randomUUID(),b=randomUUID(),c=randomUUID(),q=[randomUUID(),randomUUID(),randomUUID()];
 const classifications=load('../lib/server/question-classifications.ts');
 const metrics=load('../lib/study-data.ts',{'@/lib/auth':{getPrivateAccess:async()=>({status:'authenticated',user:{id:owner}})},'@/lib/db':{hasDatabaseConfig:()=>true,getDb:()=>db,dbQuery:async(sql,args)=>(await db.query(sql,args))[0]},'@/lib/server/internal-questions':{loadAvailableQuestionCount:async()=>606},'@/lib/server/question-classifications':classifications});
 try{await db.beginTransaction();
  await db.query('INSERT INTO profiles(id) VALUES (?),(?)',[owner,other]);
  await db.query('INSERT INTO exam_books(id,year,question_count) VALUES (?,2021,3)',[exam]);
  for(let i=0;i<3;i++)await db.query("INSERT INTO questions(id,exam_id,question_number,stem) VALUES (?,?,?,'Questão de teste')",[q[i],exam,i+1]);
  for(const [id,user,status,count] of [[a,owner,'em_andamento',3],[b,owner,'corrigido',2],[c,other,'em_andamento',1]])await db.query("INSERT INTO attempts(id,user_id,exam_id,mode,status,started_at,question_count,correct_count,wrong_count,blank_count) VALUES (?,?,?,'lista',?,UTC_TIMESTAMP(3),?,1,0,1)",[id,user,exam,status,count]);
  for(const [attempt,question,selected,correct,confirmed] of [[a,q[0],'A',1,true],[a,q[1],'B',0,true],[a,q[2],'C',null,false],[b,q[0],'A',1,false],[b,q[1],null,null,false],[c,q[0],'A',1,true]])await db.query('INSERT INTO attempt_answers(id,attempt_id,question_id,selected_letter,is_correct,confirmed_at) VALUES (?,?,?,?,?,?)',[randomUUID(),attempt,question,selected,correct,confirmed?new Date():null]);
  await db.query('UPDATE attempts SET submitted_at=UTC_TIMESTAMP(3) WHERE id=?',[b]);
  for(const [user,seconds] of [[owner,30],[owner,45],[other,60]]){const id=randomUUID();await db.query("INSERT INTO study_activity_sessions(id,user_id,route,activity,active_seconds) VALUES (?,?,'/flashcards','Flashcards',?)",[id,user,seconds]);await db.query('INSERT INTO study_activity_ticks(session_id,sequence_number,seconds,recorded_at) VALUES (?,1,?,UTC_TIMESTAMP(3))',[id,seconds]);}
  const old=randomUUID();await db.query("INSERT INTO study_activity_sessions(id,user_id,route,activity,active_seconds) VALUES (?,?,'/tutor','Tutor',900)",[old,owner]);await db.query('INSERT INTO study_activity_ticks(session_id,sequence_number,seconds,recorded_at) VALUES (?,1,900,DATE_SUB(?,INTERVAL 1 SECOND))',[old,metrics.startOfWeek()]);
  await db.query('INSERT INTO study_sessions(id,user_id,minutes_studied,started_at,completed_at) VALUES (?,?,999,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))',[randomUUID(),owner]);
  let snapshot=await metrics.getDashboardSnapshot();assert.equal(snapshot.status,'ready');assert.equal(snapshot.questionsResolved,3);assert.equal(snapshot.correctAnswers,2);assert.equal(snapshot.accuracyPercent,67);assert.equal(snapshot.correctedAttempts,1);assert.equal(snapshot.weeklySeconds,75);assert.equal(snapshot.weeklyMinutes,1);assert.equal(snapshot.weeklySessions.reduce((n,s)=>n+s.sessions,0),2);
  await db.query("UPDATE attempts SET status='corrigido',submitted_at=UTC_TIMESTAMP(3) WHERE id=?",[a]);await db.query('UPDATE attempt_answers SET is_correct=0 WHERE attempt_id=? AND question_id=?',[a,q[2]]);
  snapshot=await metrics.getDashboardSnapshot();assert.equal(snapshot.questionsResolved,4);assert.equal(snapshot.correctAnswers,2);assert.equal(snapshot.accuracyPercent,50);assert.equal(snapshot.weeklySeconds,75);
 }finally{await db.rollback();await db.end();}
});
