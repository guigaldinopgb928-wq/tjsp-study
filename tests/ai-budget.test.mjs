import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import mysql from 'mysql2/promise';
import { databaseConfig } from '../lib/database-config.mjs';
const require=createRequire(import.meta.url),module={exports:{}};
const code=ts.transpileModule(readFileSync(new URL('../lib/server/ai-budget.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
new Function('require','module','exports',code)(id=>id==='@/lib/db'?{getDb:()=>null}:require(id),module,module.exports);
const {estimateAiReservation,budgetModel,reserveAiBudget,aiBudgetLimits}=module.exports;
test('centavos exatos, default seguro, modelo fixo e reserva inclui imagem/saída',()=>{
 const input={model:'gpt-4.1-mini',instructions:'',input:'',schema:{},maxTokens:100,imageCount:0};
 assert.equal(budgetModel(input.model),'gpt-4.1-mini-2025-04-14');
 assert.throws(()=>budgetModel('gpt-4.1'),{code:'ai_model_budget_unknown'});
 assert.equal(estimateAiReservation(input),Math.ceil(((2+8192)*8+100*32)/10));
 assert.ok(estimateAiReservation({...input,input:'çã🚀',imageCount:1})>estimateAiReservation(input));
 assert.throws(()=>estimateAiReservation({...input,maxTokens:8001}));
 const previous=process.env.AI_DAILY_BUDGET_USD;
 try{process.env.AI_DAILY_BUDGET_USD='0.01';assert.equal(aiBudgetLimits().daily,10000);process.env.AI_DAILY_BUDGET_USD='NaN';assert.throws(()=>aiBudgetLimits());}finally{if(previous===undefined)delete process.env.AI_DAILY_BUDGET_USD;else process.env.AI_DAILY_BUDGET_USD=previous;}
});
test('sem banco ou pausado bloqueia antes de qualquer transporte',async()=>{
 await assert.rejects(reserveAiBudget(100,'test','gpt-4.1-mini'),{code:'ai_budget_unavailable'});
 const before=process.env.AI_ENABLED;try{process.env.AI_ENABLED='false';await assert.rejects(reserveAiBudget(100,'test','gpt-4.1-mini'),{code:'ai_disabled'});}finally{if(before===undefined)delete process.env.AI_ENABLED;else process.env.AI_ENABLED=before;}
});
test('MySQL: reservas concorrentes nunca ultrapassam o saldo e reinício não apaga consumo',{skip:!process.env.MYSQL_TEST_URL},async()=>{
 const config=databaseConfig(process.env.MYSQL_TEST_URL);assert.equal(config.host,'127.0.0.1');assert.equal(config.database,'tjspstudy_test');
 const db=mysql.createPool({...config,connectionLimit:5});
 const prevMonth=process.env.AI_DAILY_BUDGET_USD,prevDay=process.env.AI_DAILY_BUDGET_USD;
 try{
  process.env.AI_DAILY_BUDGET_USD='0.01';process.env.AI_DAILY_BUDGET_USD='0.01';
  await db.query('DELETE FROM ai_budget_reservations');await db.query('DELETE FROM ai_budget_periods');
  const result=await Promise.allSettled(Array.from({length:10},()=>reserveAiBudget(3000,'budget-test','gpt-4.1-mini',db)));
  assert.equal(result.filter(r=>r.status==='fulfilled').length,3);
  const [rows]=await db.query('SELECT reserved_microusd,request_count FROM ai_budget_periods');assert.equal(rows.length,2);for(const row of rows){assert.equal(Number(row.reserved_microusd),9000);assert.equal(Number(row.request_count),3);}
  await assert.rejects(reserveAiBudget(1001,'budget-test','gpt-4.1-mini',db),{code:'ai_budget_exhausted'});
  await reserveAiBudget(1000,'budget-test','gpt-4.1-mini',db);
  await assert.rejects(reserveAiBudget(1,'budget-test','gpt-4.1-mini',db),{code:'ai_budget_exhausted'});
 }finally{
  await db.query('DELETE FROM ai_budget_reservations');await db.query('DELETE FROM ai_budget_periods');await db.end();
  if(prevMonth===undefined)delete process.env.AI_DAILY_BUDGET_USD;else process.env.AI_DAILY_BUDGET_USD=prevMonth;
  if(prevDay===undefined)delete process.env.AI_DAILY_BUDGET_USD;else process.env.AI_DAILY_BUDGET_USD=prevDay;
 }
});
