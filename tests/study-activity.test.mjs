import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import ts from 'typescript';
import mysql from 'mysql2/promise';
import {databaseConfig} from '../lib/database-config.mjs';
function load(relative,mocks={}){const out={exports:{}};new Function('require','module','exports',ts.transpileModule(readFileSync(new URL(relative,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id=>{if(id in mocks)return mocks[id];throw Error('Unexpected import:'+id);},out,out.exports);return out.exports;}
class LearningError extends Error{constructor(code,message,status){super(message);this.code=code;this.status=status;}}
const client=load('../lib/study-activity-client.ts');
const service=load('../lib/server/study-activity.ts',{'@/lib/server/learning-support':{LearningError},'@/lib/study-activity-client':client});
test('tempo ativo é limitado ao relógio do servidor, às outras abas e a intervalos recentes',()=>{
 assert.equal(service.creditStudySeconds(15,16,16),15);
 assert.equal(service.creditStudySeconds(500,16,16),16);
 assert.equal(service.creditStudySeconds(30,30,2),2);
 assert.equal(service.creditStudySeconds(500,60,60),30);
 assert.equal(service.creditStudySeconds(15,121,121),0);
 assert.equal(service.creditStudySeconds(-1,20,20),0);
 assert.equal(client.studyActivityName('/configuracoes'),null);
 assert.equal(client.studyActivityName('/simulados/'+randomUUID()),'Simulados e provas');
 assert.equal(client.studyActivityName('//evil.test'),null);
});
test('MySQL: estudo persiste contexto, tempo e autorrelato, com repetição e isolamento entre usuários',{skip:!process.env.MYSQL_TEST_URL},async()=>{
 const config=databaseConfig(process.env.MYSQL_TEST_URL);assert.equal(config.database,'tjspstudy_test');assert.ok(['localhost','127.0.0.1'].includes(config.host));
 const db=mysql.createPool(config),user=randomUUID(),other=randomUUID(),id=randomUUID();
 try{
  await db.query('INSERT INTO profiles(id,email,display_name) VALUES (?,?,?),(?,?,?)',[user,user+'@example.test','Activity',other,other+'@example.test','Other']);
  const input={id,route:'/jogos',subject:'Português',topic:'Crase',label:'Jogo'};
  await service.startStudyActivity(db,user,input);await service.startStudyActivity(db,user,input);
  const [[started]]=await db.query('SELECT TIMESTAMPDIFF(SECOND,started_at,UTC_TIMESTAMP(3)) AS lag_seconds, started_at=last_seen_at AS same_clock FROM study_activity_sessions WHERE id=?',[id]);
  assert.ok(Math.abs(Number(started.lag_seconds))<3,'session creation uses UTC regardless of server time zone');
  assert.equal(Number(started.same_clock),1);
  await assert.rejects(service.startStudyActivity(db,other,input),{status:404});
  await db.query('UPDATE study_activity_sessions SET last_seen_at=DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 30 SECOND) WHERE id=?',[id]);
  await db.query('UPDATE study_activity_clock SET last_credit_at=DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 30 SECOND) WHERE user_id=?',[user]);
  const inputTick={id,sequence:1,activeSeconds:15};
  const ticks=await Promise.all([service.heartbeatStudyActivity(db,user,inputTick),service.heartbeatStudyActivity(db,user,inputTick)]);
  assert.equal(ticks.filter(t=>t.duplicate).length,1);assert.equal(ticks[0].activeSeconds,15);
  await assert.rejects(service.heartbeatStudyActivity(db,other,inputTick),{status:404});
  await service.annotateStudyActivity(db,user,{id,subject:'Português',topic:'Crase',learnedNote:'Aprendi a distinguir artigo de preposição.'});
  await assert.rejects(service.annotateStudyActivity(db,other,{id,subject:'',topic:'',learnedNote:'invadir'}),{status:404});
  let history=await service.studyActivityHistory(db,user);assert.equal(history.total,1);assert.equal(history.totalSeconds,15);assert.equal(history.records[0].topic,'Crase');assert.match(history.records[0].learnedNote,/preposição/);
  assert.equal((await service.studyActivityHistory(db,other)).total,0);
  assert.equal((await service.studyActivityHistory(db,user,1)).records.length,0);
  // A tab resuming after a long offline period receives no retroactive study time.
  await db.query('UPDATE study_activity_sessions SET last_seen_at=DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 180 SECOND) WHERE id=?',[id]);
  await service.heartbeatStudyActivity(db,user,{id,sequence:2,activeSeconds:100});
  history=await service.studyActivityHistory(db,user);assert.equal(history.totalSeconds,15);
  const second=randomUUID();await service.startStudyActivity(db,user,{...input,id:second});
  await db.query('UPDATE study_activity_sessions SET last_seen_at=DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 30 SECOND) WHERE user_id=?',[user]);
  await db.query('UPDATE study_activity_clock SET last_credit_at=DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 30 SECOND) WHERE user_id=?',[user]);
  await Promise.all([service.heartbeatStudyActivity(db,user,{id,sequence:3,activeSeconds:130}),service.heartbeatStudyActivity(db,user,{id:second,sequence:1,activeSeconds:30})]);
  assert.equal((await service.studyActivityHistory(db,user)).totalSeconds,45);
 }finally{await db.query('DELETE FROM profiles WHERE id IN (?,?)',[user,other]);await db.end();}
});
