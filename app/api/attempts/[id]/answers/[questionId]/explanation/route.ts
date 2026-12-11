import { NextRequest,NextResponse } from "next/server";
import {z} from "zod";
import {getAuthorizedAdmin,apiError} from "@/lib/server/study-api";
import {questionExplanation} from "@/lib/server/question-feedback";
import {learningError} from "@/lib/server/learning-support";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function POST(request:NextRequest,context:{params:Promise<{id:string;questionId:string}>}) {
  const access=await getAuthorizedAdmin();if(access.response)return access.response;
  const body=z.object({retry:z.boolean().default(false)}).strict().safeParse(await request.json().catch(()=>({})));
  const params=z.object({id:z.string().uuid(),questionId:z.string().uuid()}).safeParse(await context.params);
  if(!body.success||!params.success)return apiError("Pedido inválido.",422);
  try {return NextResponse.json(await questionExplanation(access.db,access.userId,params.data.id,params.data.questionId,body.data.retry));}
  catch(error){return learningError(error);}
}
