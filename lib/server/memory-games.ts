import {randomInt,randomUUID} from "node:crypto";
import type {Pool,RowDataPacket} from "mysql2/promise";
import {LearningError,parseJson} from "@/lib/server/learning-support";
import {nextFlashcardReview} from "@/lib/flashcard-schedule";

export type GameMode = "survival" | "cloze" | "error_hunt";
type Exercise = {id:string;catalogId:string;subject:string;theme:string;prompt:string;answer:string;aliases:string[];choices:string[];explanation:string;sourceTitle:string;page:number;href:string};
type Session = RowDataPacket & {id:string;mode:GameMode;status:string;deck_json:unknown;position:number;lives:number;correct_count:number;streak:number;best_streak:number;last_result_json:unknown};
export function normalizeMemoryAnswer(value:string){return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ").replace(/[.!?;:]+$/g,"");}
export function checkMemoryAnswer(answer:string,aliases:string[]){const value=normalizeMemoryAnswer(answer);return value.length>0&&aliases.some(alias=>normalizeMemoryAnswer(alias)===value);}
function shuffle<T>(values:T[]){const result=[...values];for(let i=result.length-1;i>0;i--){const j=randomInt(i+1);[result[i],result[j]]=[result[j],result[i]];}return result;}
export function publicMemorySession(row:Session){
 const deck=parseJson<Exercise[]>(row.deck_json,[]);const index=Number(row.position);const e=row.status==="active"?deck[index]:undefined;
 return {id:row.id,mode:row.mode,status:row.status,position:index,total:deck.length,lives:Number(row.lives),correctCount:Number(row.correct_count),streak:Number(row.streak),bestStreak:Number(row.best_streak),lastFeedback:parseJson(row.last_result_json,null),question:e?{id:e.id,subject:e.subject,theme:e.theme,prompt:e.prompt,choices:row.mode==="cloze"?[]:e.choices}:null};
}
export async function getMemorySession(db:Pool,userId:string,id:string){const [rows]=await db.query<Session[]>("SELECT * FROM memory_sessions WHERE id=? AND user_id=?",[id,userId]);if(!rows.length)throw new LearningError("game_not_found","Partida não encontrada.",404);return publicMemorySession(rows[0]);}
export async function startMemorySession(db:Pool,userId:string,input:{mode:GameMode;subject?:string;theme?:string;topicId?:string;reviewOnly?:boolean}){
 const params:unknown[]=[];const conditions=["x.active=1","c.active=1"];
 if(input.mode!=="survival"){conditions.push("x.kind=?");params.push(input.mode);}
 if(input.subject){conditions.push("COALESCE(t.subject,c.subject)=?");params.push(input.subject);}
 if(input.theme){conditions.push("COALESCE(t.theme,c.theme)=?");params.push(input.theme);}
 if(input.topicId){conditions.push("x.topic_id=?");params.push(input.topicId);}
 if(input.reviewOnly){conditions.push("EXISTS(SELECT 1 FROM memory_mistakes m WHERE m.exercise_id=x.id AND m.user_id=? AND m.status='pending')");params.push(userId);}
 const [rows]=await db.query<RowDataPacket[]>(`SELECT x.*,COALESCE(t.subject,c.subject) AS subject,COALESCE(t.theme,c.theme) AS theme,p.document_id,p.page_number,d.title FROM memory_exercises x JOIN flashcard_catalog c ON c.id=x.catalog_id LEFT JOIN study_topics t ON t.id=x.topic_id JOIN source_pages p ON p.id=x.source_page_id JOIN source_documents d ON d.id=p.document_id WHERE ${conditions.join(" AND ")} ORDER BY x.id LIMIT 1000`,params);
 if(!rows.length)throw new LearningError("no_game_questions","Não há desafios desta seleção. Escolha outra matéria ou modalidade.",422);
 const deck:Exercise[]=shuffle(rows).slice(0,input.mode==="survival"?1000:10).map(r=>({id:r.id,catalogId:r.catalog_id,subject:r.subject,theme:r.theme,prompt:r.prompt,answer:r.answer,aliases:parseJson(r.aliases_json,[]),choices:shuffle(parseJson<string[]>(r.choices_json,[])),explanation:r.explanation,sourceTitle:r.title,page:Number(r.page_number),href:`/api/materials/${r.document_id}#page=${r.page_number}`}));
 const id=randomUUID();const connection=await db.getConnection();try{await connection.beginTransaction();
 await connection.query("SELECT id FROM profiles WHERE id=? FOR UPDATE",[userId]);
 await connection.query("UPDATE memory_sessions SET status='finished',updated_at=UTC_TIMESTAMP(3) WHERE user_id=? AND status='active'",[userId]);
 await connection.query("INSERT INTO memory_sessions(id,user_id,mode,deck_json) VALUES (?,?,?,?)",[id,userId,input.mode,JSON.stringify(deck)]);
 await connection.commit();}catch(e){await connection.rollback();throw e;}finally{connection.release();}
 return getMemorySession(db,userId,id);
}
export async function answerMemorySession(db:Pool,userId:string,input:{sessionId:string;position:number;answer:string}){
 const connection=await db.getConnection();try{await connection.beginTransaction();
 const [rows]=await connection.query<Session[]>("SELECT * FROM memory_sessions WHERE id=? AND user_id=? FOR UPDATE",[input.sessionId,userId]);
 const row=rows[0];if(!row)throw new LearningError("game_not_found","Partida não encontrada.",404);
 const [existing]=await connection.query<RowDataPacket[]>("SELECT feedback_json FROM memory_answers WHERE session_id=? AND position=?",[input.sessionId,input.position]);
 if(existing.length){await connection.commit();return {session:publicMemorySession(row),feedback:parseJson(existing[0].feedback_json,{}),idempotent:true};}
 if(row.status!=="active"||Number(row.position)!==input.position)throw new LearningError("game_position_conflict","Esta etapa já mudou. Reabra a partida para continuar.",409);
 const deck=parseJson<Exercise[]>(row.deck_json,[]);const exercise=deck[input.position];if(!exercise)throw new LearningError("game_invalid","Desafio indisponível.",409);
 const correct=row.mode==="cloze"?checkMemoryAnswer(input.answer,exercise.aliases):input.answer===exercise.answer;
 const lives=Math.max(0,Number(row.lives)-(row.mode==="survival"&&!correct?1:0));const position=input.position+1;const streak=correct?Number(row.streak)+1:0;
 const bestStreak=Math.max(Number(row.best_streak),streak);const correctCount=Number(row.correct_count)+(correct?1:0);
 const status=position>=deck.length||(row.mode==="survival"&&lives===0)?"finished":"active";
 const feedback={correct,answer:exercise.answer,explanation:exercise.explanation,sourceTitle:exercise.sourceTitle,page:exercise.page,href:exercise.href,reviewScheduled:!correct};
 await connection.query("INSERT INTO memory_answers(session_id,position,answer,correct,feedback_json) VALUES (?,?,?,?,?)",[row.id,input.position,input.answer,correct?1:0,JSON.stringify(feedback)]);
 await connection.query("UPDATE memory_sessions SET position=?,lives=?,correct_count=?,streak=?,best_streak=?,status=?,last_result_json=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?",[position,lives,correctCount,streak,bestStreak,status,JSON.stringify(feedback),row.id]);
 // Game results use the same private flashcard schedule as ordinary revision.
 await connection.query(`INSERT INTO flashcards(id,user_id,catalog_id,front_md,back_md,interval_days) SELECT ?,?,id,front_md,back_md,0 FROM flashcard_catalog WHERE id=? ON DUPLICATE KEY UPDATE catalog_id=VALUES(catalog_id)`,[randomUUID(),userId,exercise.catalogId]);
 const [cards]=await connection.query<RowDataPacket[]>("SELECT id,interval_days,repetitions FROM flashcards WHERE user_id=? AND catalog_id=? FOR UPDATE",[userId,exercise.catalogId]);
 const card=cards[0];const schedule=nextFlashcardReview(correct?"good":"again",Number(card.interval_days),Number(card.repetitions));
 await connection.query("UPDATE flashcards SET interval_days=?,next_review_at=?,repetitions=? WHERE id=?",[schedule.intervalDays,schedule.nextReviewAt,schedule.repetitions,card.id]);
 await connection.query("INSERT INTO flashcard_reviews(id,user_id,flashcard_id,grade) VALUES (?,?,?,?)",[randomUUID(),userId,card.id,schedule.grade]);
 if(!correct)await connection.query("INSERT INTO memory_mistakes(user_id,exercise_id,next_review_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE times_wrong=times_wrong+1,status='pending',next_review_at=VALUES(next_review_at)",[userId,exercise.id,schedule.nextReviewAt]);
 else await connection.query("UPDATE memory_mistakes SET status='reviewed',next_review_at=? WHERE user_id=? AND exercise_id=?",[schedule.nextReviewAt,userId,exercise.id]);
 await connection.commit();return {session:publicMemorySession({...row,position,lives,correct_count:correctCount,streak,best_streak:bestStreak,status,last_result_json:feedback}),feedback,idempotent:false};
 }catch(e){await connection.rollback();throw e;}finally{connection.release();}
}
export async function memoryOverview(db:Pool,userId:string){
 const [catalog]=await db.query<RowDataPacket[]>("SELECT COALESCE(t.subject,c.subject) AS subject,COALESCE(t.theme,c.theme) AS theme,x.kind,COUNT(*) AS total FROM memory_exercises x JOIN flashcard_catalog c ON c.id=x.catalog_id LEFT JOIN study_topics t ON t.id=x.topic_id WHERE x.active=1 AND c.active=1 GROUP BY COALESCE(t.subject,c.subject),COALESCE(t.theme,c.theme),x.kind ORDER BY subject,theme");
 const [topics]=await db.query<RowDataPacket[]>(`SELECT t.id,t.subject,t.theme,t.parent_theme AS parentTheme,t.syllabus_ref AS syllabusRef,t.syllabus_excerpt AS syllabusExcerpt,p.document_id AS syllabusDocumentId,p.page_number AS syllabusPage,COALESCE(e.cloze_count,0) AS clozeCount,COALESCE(e.hunt_count,0) AS huntCount FROM study_topics t JOIN source_pages p ON p.id=t.syllabus_page_id LEFT JOIN (SELECT x.topic_id,SUM(x.kind='cloze') AS cloze_count,SUM(x.kind='error_hunt') AS hunt_count FROM memory_exercises x JOIN flashcard_catalog c ON c.id=x.catalog_id WHERE x.active=1 AND c.active=1 GROUP BY x.topic_id) e ON e.topic_id=t.id ORDER BY t.display_order,t.id`);
 const [stats]=await db.query<RowDataPacket[]>("SELECT COUNT(*) AS sessions,COALESCE(MAX(CASE WHEN mode='survival' THEN best_streak ELSE 0 END),0) AS bestStreak,COALESCE(SUM(correct_count),0) AS correct FROM memory_sessions WHERE user_id=?",[userId]);
 const [active]=await db.query<RowDataPacket[]>("SELECT id FROM memory_sessions WHERE user_id=? AND status='active' ORDER BY updated_at DESC LIMIT 1",[userId]);
 const [review]=await db.query<RowDataPacket[]>("SELECT COUNT(*) AS total FROM memory_mistakes WHERE user_id=? AND status='pending'",[userId]);
 return {catalog,topics,stats:stats[0],activeId:active[0]?.id??null,pendingReviews:Number(review[0].total)};
}
export async function memoryMistakes(db:Pool,userId:string){
 const [rows]=await db.query<RowDataPacket[]>(`SELECT m.times_wrong,m.next_review_at,x.id,x.catalog_id,x.prompt,x.answer,x.explanation,COALESCE(t.subject,c.subject) AS subject,COALESCE(t.theme,c.theme) AS theme,p.document_id,p.page_number,d.title FROM memory_mistakes m JOIN memory_exercises x ON x.id=m.exercise_id JOIN flashcard_catalog c ON c.id=x.catalog_id LEFT JOIN study_topics t ON t.id=x.topic_id JOIN source_pages p ON p.id=x.source_page_id JOIN source_documents d ON d.id=p.document_id WHERE m.user_id=? AND m.status='pending' ORDER BY m.next_review_at,x.id`,[userId]);
 return rows.map(r=>({...r,href:`/api/materials/${r.document_id}#page=${r.page_number}`}));
}
