import {NextRequest} from "next/server";
import type {RowDataPacket} from "mysql2/promise";
import {z} from "zod";
import {getAuthorizedAdmin,apiError} from "@/lib/server/study-api";
import {parseJson} from "@/lib/server/learning-support";
import {materialResponse} from "@/lib/server/private-material";
export const dynamic="force-dynamic";
export async function GET(request:NextRequest,context:{params:Promise<{questionId:string;index:string}>}) {
  const access=await getAuthorizedAdmin();if(access.response)return access.response;
  const parsed=z.object({questionId:z.string().uuid(),index:z.string().regex(/^\d{1,2}$/)}).safeParse(await context.params);
  if(!parsed.success)return apiError("Figura inválida.",404);
  const {questionId,index}=parsed.data;
  const [rows]=await access.db.query<RowDataPacket[]>("SELECT t.evidence_json FROM question_transcriptions t JOIN questions q ON q.id=t.question_id JOIN exam_books e ON e.id=q.exam_id JOIN source_assets a ON a.document_id=e.source_document_id AND a.sha256=t.source_sha256 WHERE t.question_id=?",[questionId]);
  const record=parseJson<{figures?:{private_path:string;sha256:string}[]}>(rows[0]?.evidence_json,{});
  const figure=record.figures?.[Number(index)];
  if(!figure)return apiError("Figura não encontrada.",404);
  try {return await materialResponse(request,figure.private_path,"image/png",figure.sha256);}
  catch{return apiError("Figura temporariamente indisponível.",503);}
}
