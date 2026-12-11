import './load-env.mjs';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { databaseConfig } from '../lib/database-config.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
const manifest = JSON.parse(await readFile('data/private/materials/questions-transcribed.json','utf8'));
const sources = JSON.parse(await readFile('data/private/materials/exams-validated.json','utf8'));
const index = JSON.parse(await readFile('data/private/materials/index.json','utf8'));
if(manifest.version!=='question-transcriptions-v1'||manifest.exams.length!==5)throw Error('Unexpected transcription manifest');
const records=[];
for(const exam of manifest.exams){
  const source=sources.exams.find(item=>item.document_id===exam.document_id&&item.answer_document_id);
  const document=index.documents.find(item=>item.id===exam.document_id);
  if(!source||!document||exam.source_sha256!==document.sha256||sha(await readFile(document.private_path))!==exam.source_sha256)throw Error('Source changed');
  if(exam.questions.length!==source.count||new Set(exam.questions.map(q=>q.question_number)).size!==source.count)throw Error('Incomplete question set');
  for(const q of exam.questions){
    if(q.status!=='ready'||q.reasons.length||q.question_number<1||q.question_number>source.count||Object.keys(q.options).join('')!=='ABCDE')throw Error(`Unverified structure ${exam.year}/${q.question_number}`);
    if(Object.values(q.options).some(text=>!text.trim()||/^Alternativa [A-E]$/.test(text))||!q.stem.trim())throw Error('Placeholder content');
    const content={stem:q.stem,passages:q.passages,options:q.options,figures:q.figures.map(f=>f.sha256)};
    if(sha(JSON.stringify(content))!==q.content_sha256)throw Error('Transcription digest mismatch');
    for(const figure of q.figures){
      if(!/^data\/private\/question-figures\/[a-f0-9]{64}\.png$/.test(figure.private_path)||sha(await readFile(figure.private_path))!==figure.sha256)throw Error('Invalid figure');
    }
    const original=source.questions.find(item=>item.question_number===q.question_number);
    if(!original||!/^[A-E]$/.test(original.correct_letter))throw Error('Missing existing key');
    records.push({exam,source,q,original,stem:[...q.passages,q.stem].filter(Boolean).join('\n\n')});
  }
}
if(records.length!==500)throw Error('Expected 500 official questions');
if(!process.argv.includes('--apply')){console.log(JSON.stringify({dryRun:true,questions:records.length,figures:records.reduce((n,r)=>n+r.q.figures.length,0),sourceHashesVerified:true}));process.exit(0);}
const db=await mysql.createConnection(databaseConfig());
try{
  await db.beginTransaction();
  const backup={createdAt:new Date().toISOString(),questions:[],options:[],transcriptions:[]};
  for(const exam of manifest.exams){
    const [rows]=await db.query('SELECT q.*, e.answer_document_id, ak.correct_letter, ak.is_official, a.sha256 AS source_sha256 FROM questions q JOIN exam_books e ON e.id=q.exam_id JOIN source_assets a ON a.document_id=e.source_document_id JOIN answer_keys ak ON ak.question_id=q.id WHERE e.source_document_id=? ORDER BY q.question_number FOR UPDATE',[exam.document_id]);
    const selected=records.filter(r=>r.exam===exam);
    if(rows.length!==selected.length)throw Error('Database question set differs');
    for(const record of selected){
      const found=rows.find(row=>Number(row.question_number)===record.q.question_number);
      if(!found||found.source_sha256!==exam.source_sha256||found.answer_document_id!==record.source.answer_document_id||!found.is_official||found.correct_letter!==record.original.correct_letter)throw Error('Database source or key differs');
      record.id=found.id;
    }
    backup.questions.push(...rows);
  }
  const ids=records.map(r=>r.id),placeholders=ids.map(()=>'?').join(',');
  const [options]=await db.query(`SELECT * FROM question_options WHERE question_id IN (${placeholders})`,ids);backup.options=options;
  const [previous]=await db.query(`SELECT * FROM question_transcriptions WHERE question_id IN (${placeholders})`,ids);backup.transcriptions=previous;
  await mkdir('work',{recursive:true});
  await writeFile(resolve('work',`questions-before-transcription-${Date.now()}.json`),JSON.stringify(backup),{flag:'wx'});
  for(const exam of manifest.exams){
    const selected=records.filter(r=>r.exam===exam),values=[],clauses=[];
    for(const r of selected){clauses.push('WHEN ? THEN ?');values.push(r.id,r.stem);}
    await db.query(`UPDATE questions SET stem=CASE id ${clauses.join(' ')} END, passage_id=NULL, image_required=0, source_column='transcribed_pdf' WHERE id IN (${selected.map(()=>'?').join(',')})`,[...values,...selected.map(r=>r.id)]);
    const optionValues=[];
    for(const r of selected)for(const letter of 'ABCDE'){
      const original=options.find(o=>o.question_id===r.id&&o.option_letter===letter);if(!original)throw Error('Missing option ID');
      optionValues.push([original.id,r.id,letter,r.q.options[letter]]);
    }
    await db.query('INSERT INTO question_options(id,question_id,option_letter,option_text) VALUES ? ON DUPLICATE KEY UPDATE option_text=VALUES(option_text)',[optionValues]);
    const rows=selected.map(r=>[r.id,exam.source_sha256,r.q.content_sha256,JSON.stringify({method:'pdf_text_transcription_v1',stem:r.stem,options:r.q.options,figures:r.q.figures,source_regions:r.q.source_regions,validation:r.q.validation,manual_override:r.q.manual_override??null})]);
    await db.query('INSERT INTO question_transcriptions(question_id,source_sha256,content_sha256,evidence_json) VALUES ? ON DUPLICATE KEY UPDATE source_sha256=VALUES(source_sha256),content_sha256=VALUES(content_sha256),evidence_json=VALUES(evidence_json),verified_at=UTC_TIMESTAMP(3)',[rows]);
  }
  const [[count]]=await db.query(`SELECT COUNT(*) AS n FROM question_transcriptions WHERE question_id IN (${placeholders})`,ids);if(Number(count.n)!==500)throw Error('Incomplete import');
  await db.commit();
  console.log(JSON.stringify({imported:500,questionIdsPreserved:true,optionIdsPreserved:true,answerKeysUnchanged:true,backupSavedPrivately:true}));
}catch(error){await db.rollback();throw error;}finally{await db.end();}
