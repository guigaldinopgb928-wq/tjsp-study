"use client";
import {useEffect,useRef,useState} from "react";
import {usePathname} from "next/navigation";
import {currentStudyContext,STUDY_CONTEXT_EVENT,studyActivityName,type StudyContext} from "@/lib/study-activity-client";

export function StudyActivityTracker(){
 const pathname=usePathname();const activity=studyActivityName(pathname);
 const [context,setContext]=useState<StudyContext|null>(null);const [paused,setPaused]=useState(false);const pausedRef=useRef(false);
 const [seconds,setSeconds]=useState(0);const [active,setActive]=useState(false);const [error,setError]=useState("");
 useEffect(()=>{pausedRef.current=paused;},[paused]);
 useEffect(()=>{
  setContext(currentStudyContext(pathname));
  const changed=(event:Event)=>{const detail=(event as CustomEvent<StudyContext&{route:string}>).detail;if(detail?.route===pathname)setContext({subject:detail.subject,topic:detail.topic,label:detail.label});};
  window.addEventListener(STUDY_CONTEXT_EVENT,changed);return()=>window.removeEventListener(STUDY_CONTEXT_EVENT,changed);
 },[pathname]);
 const subject=context?.subject??"",topic=context?.topic??"",label=context?.label??activity??"";
 useEffect(()=>{
  if(!activity)return;let disposed=false,ready=false,activeMs=0,sequence=0,lastTick=performance.now(),lastInput=performance.now(),lastSent=performance.now();
  const id=crypto.randomUUID();setSeconds(0);setError("");setActive(false);
  async function send(body:object){const response=await fetch("/api/study-activity",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),keepalive:true});const data=await response.json();if(!response.ok)throw Error(data.error?.message??"Registro de estudo indisponível.");return data;}
  let queue=send({action:"start",id,route:pathname,subject,topic,label}).then(()=>{ready=true;}).catch(()=>{if(!disposed)setError("Não foi possível iniciar o registro. Recarregue para tentar novamente.");});
  function flush(){if(!ready)return;const snapshot=Math.floor(activeMs/1000);const seq=++sequence;queue=queue.then(()=>send({action:"heartbeat",id,sequence:seq,activeSeconds:snapshot})).then(()=>{window.dispatchEvent(new Event("tjsp:study-saved"));if(!disposed)setError("");}).catch(()=>{if(!disposed)setError("Falha ao salvar o intervalo recente. Tentando novamente…");});}
  const interact=()=>{lastInput=performance.now();};
  const visibility=()=>{flush();lastTick=performance.now();if(document.visibilityState==="visible")lastInput=performance.now();};
  const leaving=()=>flush();
  const events=["pointerdown","pointermove","keydown","scroll","focus"] as const;
  for(const event of events)window.addEventListener(event,interact,{passive:true});
  document.addEventListener("visibilitychange",visibility);window.addEventListener("pagehide",leaving);
  const timer=window.setInterval(()=>{const now=performance.now();const studying=ready&&!pausedRef.current&&document.visibilityState==="visible"&&document.hasFocus()&&now-lastInput<60000;
   if(studying)activeMs+=Math.min(2000,Math.max(0,now-lastTick));lastTick=now;
   setSeconds(Math.floor(activeMs/1000));setActive(studying);
   if(now-lastSent>=15000){lastSent=now;flush();}
  },1000);
  return()=>{disposed=true;clearInterval(timer);for(const event of events)window.removeEventListener(event,interact);document.removeEventListener("visibilitychange",visibility);window.removeEventListener("pagehide",leaving);flush();};
 },[pathname,activity,subject,topic,label]);
 if(!activity)return null;
 return <div style={{padding:"8px 26px",borderBottom:"1px solid var(--line)",display:"flex",gap:12,flexWrap:"wrap",alignItems:"center",color:"var(--ink-muted)",fontSize:12}}>
  <span>{paused?"Registro pausado":active?"Estudo em andamento":"Registro aguardando atividade"} · {Math.floor(seconds/60)} min {seconds%60}s{subject&&` · ${subject}`}{topic&&` · ${topic}`}</span>
  <button className="action-button secondary" type="button" style={{padding:"5px 9px",fontSize:11}} onClick={()=>setPaused(value=>!value)}>{paused?"Retomar registro":"Pausar registro"}</button>
  <a href="/desempenho">Meu histórico</a>{error&&<span role="alert">{error}</span>}
 </div>;
}
