import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
class LearningError extends Error { constructor(code,message,status) { super(message); this.code=code; this.status=status; } }
const source=readFileSync(new URL('../lib/server/tutor-error-context.ts',import.meta.url),'utf8');
const output={exports:{}};
const mocks={
  '@/lib/server/learning-support':{LearningError},
  '@/lib/server/internal-questions':{validAnswerKeySql:'VALID_KEY_CONTRACT',attachOptions:async(_db,rows)=>rows.map(row=>({...row,stem:'Texto compartilhado\n'+row.stem,question_options:[{option_letter:'A',option_text:'Alternativa A'}],image_required:false}))},
};
new Function('require','module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id=>mocks[id],output,output.exports);
const {tutorErrorContext}=output.exports;

test('tutor comum não consulta respostas ou gabaritos',async()=>{
  assert.equal(await tutorErrorContext({query(){throw Error('unexpected')}},'owner'),null);
});
test('contexto de revisão exige dono, tentativa corrigida e gabarito elegível',async()=>{
  let called=false;
  const db={async query(sql,args){
    called=true; assert.deepEqual(args,['error','owner']); assert.match(sql,/eq\.user_id=\?/); assert.match(sql,/a\.status='corrigido'/); assert.match(sql,/VALID_KEY_CONTRACT/);
    return [[{id:'question',stem:'Enunciado',correct_letter:'B',selected_letter:'A',is_official:1,question_number:7,exam_name:'Prova',source_document_id:'doc',source_page_number:3}]];
  }};
  const context=await tutorErrorContext(db,'owner','error');
  assert.ok(called); assert.equal(context.correctLetter,'B'); assert.equal(context.selectedLetter,'A');
  assert.equal(context.stem,'Texto compartilhado\nEnunciado'); assert.equal(context.answerSource,'gabarito oficial recebido');
  await assert.rejects(tutorErrorContext({query:async()=>[[]]},'intruder','error'),{code:'error_not_found',status:404});
});
test('conversa reaberta recupera o contexto e impede trocar questão ou dono',async()=>{
  const db={async query(sql,args){
    if(sql.includes('FROM tutor_threads')){assert.deepEqual(args,['thread','owner']);return [[{error_queue_id:'original'}]];}
    assert.deepEqual(args,['original','owner']);return [[]];
  }};
  await assert.rejects(tutorErrorContext(db,'owner','different','thread'),{code:'thread_context_mismatch'});
  await assert.rejects(tutorErrorContext(db,'owner',undefined,'thread'),{code:'error_not_found'});
  await assert.rejects(tutorErrorContext({query:async()=>[[]]},'other',undefined,'thread'),{code:'thread_not_found'});
});
