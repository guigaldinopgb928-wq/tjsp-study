import { NextResponse } from "next/server";
import { getPrivateAccess } from "@/lib/auth";
import { aiBudgetStatus, budgetModel } from "@/lib/server/ai-budget";
export const dynamic = "force-dynamic";
export async function POST() {
  const access = await getPrivateAccess();
  if(access.status!=="authenticated") return NextResponse.json({ok:false,blocker:"Acesso privado não autenticado/autorizado."},{status:401});
  try {
    if(!process.env.OPENAI_API_KEY?.trim()) throw Error("not configured");
    const model=budgetModel(process.env.OPENAI_MODEL?.trim()??"");
    return NextResponse.json({ok:true,model,budget:await aiBudgetStatus(),providerTested:false,message:"Configuração e limites conferidos sem chamada paga à OpenAI."});
  } catch { return NextResponse.json({ok:false,blocker:"Configuração ou controle financeiro da IA indisponível."},{status:503}); }
}
