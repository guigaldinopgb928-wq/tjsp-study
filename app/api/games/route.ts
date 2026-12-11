import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {apiError,getAuthorizedAdmin} from "@/lib/server/study-api";
import {learningError} from "@/lib/server/learning-support";
import {answerMemorySession,getMemorySession,memoryMistakes,memoryOverview,startMemorySession} from "@/lib/server/memory-games";
export const dynamic="force-dynamic";
const input=z.discriminatedUnion("action",[
 z.object({action:z.literal("start"),mode:z.enum(["survival","cloze","error_hunt"]),subject:z.string().max(100).optional(),theme:z.string().max(120).optional(),topicId:z.string().min(1).max(80).optional(),reviewOnly:z.boolean().optional()}).strict(),
 z.object({action:z.literal("answer"),sessionId:z.string().uuid(),position:z.number().int().min(0).max(1000),answer:z.string().max(1000)}).strict(),
]);
export async function GET(request:NextRequest){const access=await getAuthorizedAdmin();if(access.response)return access.response;try{
 const id=request.nextUrl.searchParams.get("id");if(id){if(!z.string().uuid().safeParse(id).success)return apiError("Partida inválida.",422);return NextResponse.json({session:await getMemorySession(access.db,access.userId,id)});}
 if(request.nextUrl.searchParams.get("review")==="1")return NextResponse.json({items:await memoryMistakes(access.db,access.userId)});
 return NextResponse.json(await memoryOverview(access.db,access.userId));
 }catch(e){return learningError(e);}}
export async function POST(request:NextRequest){const access=await getAuthorizedAdmin();if(access.response)return access.response;const parsed=input.safeParse(await request.json().catch(()=>null));if(!parsed.success)return apiError("Dados da partida inválidos.",422);
 try{return NextResponse.json(parsed.data.action==="start"?{session:await startMemorySession(access.db,access.userId,parsed.data)}:await answerMemorySession(access.db,access.userId,parsed.data));}catch(e){return learningError(e);}}
