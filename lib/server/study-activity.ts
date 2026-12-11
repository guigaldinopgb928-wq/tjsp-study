import type {Pool,RowDataPacket} from "mysql2/promise";
import {LearningError} from "@/lib/server/learning-support";
import {studyActivityName} from "@/lib/study-activity-client";

type ActivityRow = RowDataPacket & {id:string; user_id:string; started_at:Date; last_seen_at:Date; active_seconds:number; reported_seconds:number; last_sequence:number};
export function creditStudySeconds(reportedDelta:number, elapsedSeconds:number, availableSeconds:number) {
  // Offline gaps are not evidence of study. An active browser sends every 15 seconds.
  if (elapsedSeconds > 120 || reportedDelta < 0) return 0;
  return Math.max(0,Math.floor(Math.min(reportedDelta, elapsedSeconds, availableSeconds, 30)));
}
const publicSession = (row:ActivityRow) => ({id:row.id,activeSeconds:Number(row.active_seconds),startedAt:new Date(row.started_at).toISOString(),lastSeenAt:new Date(row.last_seen_at).toISOString()});
export async function startStudyActivity(db:Pool,userId:string,input:{id:string;route:string;subject:string;topic:string;label:string}) {
  const activity=studyActivityName(input.route);
  if(!activity)throw new LearningError("invalid_study_route","Esta página não registra estudo.",422);
  const connection=await db.getConnection();
  try {await connection.beginTransaction();await connection.query("SELECT id FROM profiles WHERE id=? FOR UPDATE",[userId]);
    const [found]=await connection.query<ActivityRow[]>("SELECT * FROM study_activity_sessions WHERE id=?",[input.id]);
    if(found.length){if(found[0].user_id!==userId)throw new LearningError("activity_not_found","Registro não encontrado.",404);await connection.commit();return publicSession(found[0]);}
    await connection.query("INSERT INTO study_activity_sessions(id,user_id,route,activity,subject,topic,label,started_at,last_seen_at) VALUES (?,?,?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))",[input.id,userId,input.route,activity,input.subject,input.topic,input.label||activity]);
    await connection.query("INSERT IGNORE INTO study_activity_clock(user_id,last_credit_at) VALUES (?,UTC_TIMESTAMP(3))",[userId]);
    const [rows]=await connection.query<ActivityRow[]>("SELECT * FROM study_activity_sessions WHERE id=? AND user_id=?",[input.id,userId]);
    await connection.commit();return publicSession(rows[0]);
  }catch(error){await connection.rollback();throw error;}finally{connection.release();}
}
export async function heartbeatStudyActivity(db:Pool,userId:string,input:{id:string;sequence:number;activeSeconds:number}) {
  const connection=await db.getConnection();
  try {await connection.beginTransaction();
    // Serialize the owner's tabs: concurrent windows cannot count the same second twice.
    await connection.query("SELECT id FROM profiles WHERE id=? FOR UPDATE",[userId]);
    const [rows]=await connection.query<ActivityRow[]>("SELECT * FROM study_activity_sessions WHERE id=? AND user_id=? FOR UPDATE",[input.id,userId]);
    const row=rows[0];if(!row)throw new LearningError("activity_not_found","Registro não encontrado.",404);
    if(input.sequence<=Number(row.last_sequence)){await connection.commit();return {...publicSession(row),duplicate:true};}
    if(input.activeSeconds<Number(row.reported_seconds))throw new LearningError("activity_out_of_order","Contagem de estudo fora de ordem.",409);
    const [[clock]]=await connection.query<RowDataPacket[]>("SELECT last_credit_at,UTC_TIMESTAMP(3) AS server_now FROM study_activity_clock WHERE user_id=? FOR UPDATE",[userId]);
    const now=new Date(clock.server_now),elapsed=(now.getTime()-new Date(row.last_seen_at).getTime())/1000,available=(now.getTime()-new Date(clock.last_credit_at).getTime())/1000;
    const seconds=creditStudySeconds(input.activeSeconds-Number(row.reported_seconds),elapsed,available);
    await connection.query("UPDATE study_activity_sessions SET active_seconds=active_seconds+?,reported_seconds=?,last_sequence=?,last_seen_at=? WHERE id=? AND user_id=?",[seconds,input.activeSeconds,input.sequence,now,input.id,userId]);
    if(seconds){
      await connection.query("INSERT INTO study_activity_ticks(session_id,sequence_number,seconds,recorded_at) VALUES (?,?,?,?)",[input.id,input.sequence,seconds,now]);
      await connection.query("UPDATE study_activity_clock SET last_credit_at=? WHERE user_id=?",[now,userId]);
    }
    await connection.commit();return {id:row.id,activeSeconds:Number(row.active_seconds)+seconds,startedAt:new Date(row.started_at).toISOString(),lastSeenAt:now.toISOString(),duplicate:false};
  }catch(error){await connection.rollback();throw error;}finally{connection.release();}
}
export async function annotateStudyActivity(db:Pool,userId:string,input:{id:string;subject:string;topic:string;learnedNote:string}) {
  const connection=await db.getConnection();try{await connection.beginTransaction();
    const [rows]=await connection.query<RowDataPacket[]>("SELECT id FROM study_activity_sessions WHERE id=? AND user_id=? FOR UPDATE",[input.id,userId]);
    if(!rows.length)throw new LearningError("activity_not_found","Registro não encontrado.",404);
    await connection.query("UPDATE study_activity_sessions SET subject=?,topic=?,learned_note=? WHERE id=? AND user_id=?",[input.subject,input.topic,input.learnedNote,input.id,userId]);
    await connection.commit();return {saved:true};
  }catch(error){await connection.rollback();throw error;}finally{connection.release();}
}
export async function studyActivityHistory(db:Pool,userId:string,page=0) {
  const [records,counts,days]=await Promise.all([
    db.query<RowDataPacket[]>("SELECT id,route,activity,subject,topic,label,learned_note,started_at,last_seen_at,active_seconds FROM study_activity_sessions WHERE user_id=? AND (active_seconds>0 OR COALESCE(learned_note,'')<>'') ORDER BY started_at DESC,id DESC LIMIT 30 OFFSET ?",[userId,page*30]),
    db.query<RowDataPacket[]>("SELECT COUNT(*) AS total,COALESCE(SUM(active_seconds),0) AS seconds FROM study_activity_sessions WHERE user_id=? AND (active_seconds>0 OR COALESCE(learned_note,'')<>'')",[userId]),
    db.query<RowDataPacket[]>(`SELECT DATE_FORMAT(CONVERT_TZ(t.recorded_at,'+00:00','-03:00'),'%Y-%m-%d') AS date,SUM(t.seconds) AS seconds FROM study_activity_ticks t JOIN study_activity_sessions s ON s.id=t.session_id WHERE s.user_id=? AND t.recorded_at>=DATE_SUB(CONVERT_TZ(DATE(CONVERT_TZ(UTC_TIMESTAMP(),'+00:00','-03:00')),'-03:00','+00:00'), INTERVAL 6 DAY) GROUP BY date ORDER BY date`,[userId]),
  ]);
  return {page,total:Number(counts[0][0].total),totalSeconds:Number(counts[0][0].seconds),days:days[0].map(row=>({date:row.date,seconds:Number(row.seconds)})),records:records[0].map(row=>({id:row.id,route:row.route,activity:row.activity,subject:row.subject,topic:row.topic,label:row.label,learnedNote:row.learned_note??"",startedAt:new Date(row.started_at).toISOString(),lastSeenAt:new Date(row.last_seen_at).toISOString(),activeSeconds:Number(row.active_seconds)}))};
}
