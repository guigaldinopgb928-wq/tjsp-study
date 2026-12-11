import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {apiError,getAuthorizedAdmin} from "@/lib/server/study-api";
import {learningError} from "@/lib/server/learning-support";
import {annotateStudyActivity,heartbeatStudyActivity,startStudyActivity,studyActivityHistory} from "@/lib/server/study-activity";
export const dynamic="force-dynamic";
const clean=(max:number)=>z.string().trim().max(max).refine(value=>Array.from(value).every(char=>char.charCodeAt(0)>=32||char==='\n'||char==='\r'||char==='\t'));
const schema=z.discriminatedUnion("action",[
 z.object({action:z.literal("start"),id:z.string().uuid(),route:clean(180),subject:clean(120).default(""),topic:clean(180).default(""),label:clean(180).default("")}).strict(),
 z.object({action:z.literal("heartbeat"),id:z.string().uuid(),sequence:z.number().int().min(1).max(100000),activeSeconds:z.number().int().min(0).max(86400)}).strict(),
 z.object({action:z.literal("annotate"),id:z.string().uuid(),subject:clean(120),topic:clean(180),learnedNote:clean(3000)}).strict(),
]);
export async function GET(request:NextRequest){const access=await getAuthorizedAdmin();if(access.response)return access.response;
 const page=Number(request.nextUrl.searchParams.get("page")??0);if(!Number.isInteger(page)||page<0||page>10000)return apiError("Página inválida.",422);
 try{return NextResponse.json(await studyActivityHistory(access.db,access.userId,page));}catch(error){return learningError(error);}}
export async function POST(request:NextRequest){const access=await getAuthorizedAdmin();if(access.response)return access.response;
 if(Number(request.headers.get("content-length")??0)>12000)return apiError("Registro muito grande.",413);
 const text=await request.text();if(text.length>12000)return apiError("Registro muito grande.",413);let body;try{body=JSON.parse(text);}catch{return apiError("Registro inválido.",422);}
 const parsed=schema.safeParse(body);if(!parsed.success)return apiError("Dados de estudo inválidos.",422);
 try {const input=parsed.data;return NextResponse.json(input.action==="start"?{session:await startStudyActivity(access.db,access.userId,input)}:input.action==="heartbeat"?{session:await heartbeatStudyActivity(access.db,access.userId,input)}:await annotateStudyActivity(access.db,access.userId,input));}catch(error){return learningError(error);}}
