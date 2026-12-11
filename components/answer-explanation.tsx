"use client";
import {useEffect,useState} from "react";

export function AnswerExplanation({attemptId,questionId}:{attemptId:string;questionId:string}) {
  const [text,setText]=useState<string|null>(null);
  const [status,setStatus]=useState("loading");
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;let polls=0;
    setText(null);setStatus("loading");
    async function load(){
      try {
        const response=await fetch(`/api/attempts/${attemptId}/answers/${questionId}/explanation`,{method:"POST",credentials:"include",headers:{"content-type":"application/json"},body:JSON.stringify({retry:retry>0}),signal:controller.signal});
        const data=await response.json();if(!response.ok)throw Error(data.error?.message??"Explicação indisponível.");
        if(controller.signal.aborted)return;
        if(data.status==="ready"){setText(data.explanation);setStatus("ready");}
        else if(data.status==="pending"&&polls++<12)timer=setTimeout(()=>void load(),2500);
        else setStatus("unavailable");
      }catch{if(!controller.signal.aborted)setStatus("unavailable");}
    }
    void load();return()=>{controller.abort();if(timer)clearTimeout(timer);};
  },[attemptId,questionId,retry]);
  return <div style={{marginTop:12,lineHeight:1.65}} aria-live="polite">
    {status==="loading"?<p>Preparando uma explicação breve… Você já pode continuar.</p>:status==="ready"?<><p>{text}</p><small>Explicação de estudo com apoio de IA.</small></>:<><p>A resposta foi corrigida. A explicação está indisponível no momento.</p><button type="button" className="action-button secondary" onClick={()=>setRetry(value=>value+1)}>Tentar explicação novamente</button></>}
  </div>;
}
