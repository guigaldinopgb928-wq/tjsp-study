"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, XCircle, LoaderCircle, Send } from "lucide-react";
import { AnswerExplanation } from "@/components/answer-explanation";
import { publishStudyContext } from "@/lib/study-activity-client";

type Option = { option_letter: string; option_text: string };
type Question = { id: string; question_number: number; stem: string; question_options: Option[]; figures?: {url:string;caption:string}[]; source_page_number: number | null; source_pages: { document_id: string; page_number: number; url: string }[]; exam_books: { year: number | null; exam_name: string; source_type: string | null; booklet_version: number | null } };
type Item = { discipline_name?: string | null; position: number; question_id: string; questions: Question | null };
type Feedback = { questionId:string; selectedLetter:string; correctLetter:string; isCorrect:boolean; keySource:string };
type Answer = { question_id: string; selected_letter: string | null; feedback?:Feedback };

function SourceText({text}:{text:string}) {
  return <>{text.split(/(⟦[^⟧]*⟧)/g).map((part,index)=>part.startsWith("⟦")&&part.endsWith("⟧")?<strong key={index}>{part.slice(1,-1)}</strong>:part)}</>;
}

export function AttemptRunner({ attemptId }: { attemptId: string }) {
  const [items, setItems] = useState<Item[]>([]);
  const [answers, setAnswers] = useState<Record<string, string | null>>({});
  const [savedAnswers, setSavedAnswers] = useState<Record<string, string | null>>({});
  const [feedbacks,setFeedbacks]=useState<Record<string,Feedback>>({});
  const [confirming,setConfirming]=useState(false);
  const [current, setCurrent] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [mode, setMode] = useState("prova_original");
  const dirty = useRef(new Map<string, { letter: string; version: number }>());
  const saveTail = useRef<Promise<void>>(Promise.resolve());
  const saveCount = useRef(0);
  const saveVersion = useRef(0);
  const submittingRef = useRef(false);
  const expirySubmitted = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/attempts/${attemptId}`, { credentials: "include", cache: "no-store", signal: controller.signal }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message ?? "Não foi possível carregar esta tentativa.");
      if (data.attempt.status === "corrigido") { window.location.replace(`/simulados/${attemptId}/resultados`); return; }
      if (data.attempt.status !== "em_andamento") throw new Error("Esta tentativa está encerrada.");
      setItems(data.items ?? []);
      const saved: Record<string, string | null> = {};
      const confirmed:Record<string,Feedback>={};
      for (const answer of (data.answers as Answer[] ?? [])) { saved[answer.question_id] = answer.selected_letter; if(answer.feedback)confirmed[answer.question_id]=answer.feedback; }
      setFeedbacks(confirmed);
      setAnswers(saved); setSavedAnswers(saved); setMode(data.attempt.mode);
      const nextUnanswered = (data.items as Item[]).findIndex((entry) => !confirmed[entry.question_id]);
      setCurrent(nextUnanswered >= 0 ? nextUnanswered : 0);
      // Server-derived remaining time + monotonic clock avoids local wall-clock changes.
      setDeadline(data.attempt.remaining_seconds !== null ? performance.now() + data.attempt.remaining_seconds * 1000 : null);
    }).catch((reason) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Não foi possível carregar esta tentativa."); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attemptId]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty.current.size) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  const restoreConfirmedAnswer = useCallback(async (questionId: string) => {
    const response = await fetch(`/api/attempts/${attemptId}`, {credentials:"include",cache:"no-store"});
    if (!response.ok) return false;
    const data = await response.json();
    const answer = (data.answers as Answer[] | undefined)?.find(entry=>entry.question_id===questionId);
    if (!answer?.feedback) return false;
    const confirmed=answer.feedback;
    setAnswers(value=>({...value,[questionId]:answer.selected_letter}));
    setSavedAnswers(value=>({...value,[questionId]:answer.selected_letter}));
    setFeedbacks(value=>({...value,[questionId]:confirmed}));
    dirty.current.delete(questionId);
    return true;
  },[attemptId]);
  const persistAnswer = useCallback(async (questionId: string, letter: string, version: number) => {
    const response = await fetch(`/api/attempts/${attemptId}/answers/${questionId}`, { method: "PUT", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ selected_letter: letter }) });
    const data = await response.json();
    if (response.status===409 && data.error?.code==="answer_already_confirmed" && await restoreConfirmedAnswer(questionId)) return;
    if (!response.ok) throw Object.assign(new Error(data.error?.message ?? "O autosave falhou. Tente novamente antes de sair."), { code: data.error?.code });
    setSavedAnswers((value) => ({ ...value, [questionId]: letter }));
    if (dirty.current.get(questionId)?.version === version) dirty.current.delete(questionId);
  }, [attemptId,restoreConfirmedAnswer]);
  const submit = useCallback(async () => {
    if (submittingRef.current) return;
    submittingRef.current = true; setSubmitting(true); setError(null);
    try {
      await saveTail.current;
      // Retry unsaved choices before submission; the server still enforces deadlines.
      for (const [questionId, choice] of dirty.current) {
        try { await persistAnswer(questionId, choice.letter, choice.version); }
        catch (reason) {
          if ((reason as { code?: string }).code === "attempt_expired") { dirty.current.clear(); break; }
          throw reason;
        }
      }
      const response = await fetch(`/api/attempts/${attemptId}/submit`, { method: "POST", credentials: "include" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message ?? "Não foi possível finalizar a prova.");
      window.location.href = `/simulados/${attemptId}/resultados`;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível finalizar a prova.");
      submittingRef.current = false; setSubmitting(false);
    }
  }, [attemptId, persistAnswer]);
  useEffect(() => {
    if (deadline === null) return;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((deadline - performance.now()) / 1000)); setRemaining(seconds);
      if (seconds === 0 && !expirySubmitted.current) { expirySubmitted.current = true; void submit(); }
    };
    tick(); const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [deadline, submit]);

  const item = items[current];
  const question = item?.questions;
  const studySubject = item?.discipline_name ?? "";
  const studyTopic = question ? `${question.exam_books.exam_name} · questão ${question.question_number}` : "";
  useEffect(() => { if (studyTopic) publishStudyContext({subject:studySubject,topic:studyTopic,label:"Resolução de questões"}); }, [studySubject,studyTopic]);
  const primaryPage = question?.source_pages?.find((page) => page.page_number === question.source_page_number) ?? question?.source_pages?.[0];
  const feedback=question?feedbacks[question.id]:undefined;
  const answered = useMemo(() => Object.values(savedAnswers).filter(Boolean).length, [savedAnswers]);
  function choose(letter: string) {
    if (!question || submittingRef.current || confirming || feedback || remaining === 0) return;
    const questionId = question.id;
    const version = ++saveVersion.current;
    dirty.current.set(questionId, { letter, version });
    setAnswers((value) => ({ ...value, [questionId]: letter })); setError(null); setSaving(true); saveCount.current += 1;
    // Serialize writes so a slower older choice never overwrites the newest one.
    saveTail.current = saveTail.current.then(() => persistAnswer(questionId, letter, version)).catch((reason) => {
      setError(reason instanceof Error ? reason.message : "O autosave falhou. Tente novamente.");
    }).finally(() => { saveCount.current -= 1; setSaving(saveCount.current > 0); });
  }
  async function confirmCurrent() {
    if(!question||!answers[question.id]||confirming||feedback||submittingRef.current)return;
    const questionId=question.id,letter=answers[questionId];setConfirming(true);setError(null);
    try {
      await saveTail.current;
      const response=await fetch(`/api/attempts/${attemptId}/answers/${questionId}`,{method:"POST",credentials:"include",headers:{"content-type":"application/json"},body:JSON.stringify({selected_letter:letter})});
      const data=await response.json();
      if(response.status===409 && data.error?.code==="answer_already_confirmed" && await restoreConfirmedAnswer(questionId))return;
      if(!response.ok)throw Error(data.error?.message??"Não foi possível corrigir a resposta.");
      dirty.current.delete(questionId);setSavedAnswers(value=>({...value,[questionId]:letter}));setFeedbacks(value=>({...value,[questionId]:data.feedback}));
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível corrigir a resposta.");}finally{setConfirming(false);}
  }
  if (loading) return <main className="content"><section className="panel"><p className="panel-kicker"><LoaderCircle size={15} className="spin" /> Carregando tentativa…</p></section></main>;
  if (error && !question) return <main className="content"><section className="status-card" role="alert"><h2>Não foi possível abrir a tentativa</h2><p>{error}</p></section></main>;
  if (!question) return <main className="content"><section className="status-card"><h2>Tentativa sem questões</h2><p>O banco não retornou itens elegíveis para esta prova.</p></section></main>;
  return <main className="content">
    <div className="eyebrow">{mode === "revisao" ? "Revisão" : mode === "prova_original" ? "Prova histórica" : mode === "lista" ? "Treino" : "Simulado"} · {question.exam_books.source_type === "apostila" ? question.exam_books.exam_name : `TJ-SP ${question.exam_books.year}`}</div>
    <div className="dashboard-head"><div><h1 className="page-title">Questão {mode === "simulado_2026" ? current + 1 : question.question_number}</h1>
      {item.discipline_name && <p className="panel-kicker">{item.discipline_name} · questão original {question.question_number}</p>}
      <p className="page-lead">{current + 1} de {items.length} · {answered} resposta(s) salva(s){saving ? " · salvando…" : ""}{remaining !== null ? ` · ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")} restantes` : ""}</p>
    </div><button className="action-button secondary" type="button" onClick={submit} disabled={submitting||confirming}>{submitting ? "Corrigindo…" : "Finalizar tentativa"} <Send size={15} /></button></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <section className="panel">
      <div className="fixture-progress"><span>Questão {current + 1} de {items.length}</span><span>{question.exam_books.source_type === "apostila" ? "Apostila · gabarito editorial" : question.exam_books.booklet_version ? `Caderno V${question.exam_books.booklet_version}` : "Caderno sem versão"}</span></div>
      <div className="question-stem" style={{whiteSpace:"pre-wrap",lineHeight:1.7,margin:"22px 0"}}><SourceText text={question.stem}/></div>
      {(question.figures??[]).map(figure=><figure key={figure.url} style={{margin:"16px 0"}}><Image src={figure.url} alt={figure.caption||"Figura desta questão"} width={1000} height={600} unoptimized style={{width:"auto",maxWidth:"100%",height:"auto",maxHeight:560,objectFit:"contain"}}/>{figure.caption&&<figcaption>{figure.caption}</figcaption>}</figure>)}
      <div className="fixture-options">{question.question_options.map(option=>{
        const selected=answers[question.id]===option.option_letter;
        const correct=feedback?.correctLetter===option.option_letter;
        return <button className={`fixture-option ${selected?"selected":""}`} key={option.option_letter} type="button" aria-pressed={selected} disabled={submitting||confirming||Boolean(feedback)||remaining===0} onClick={()=>choose(option.option_letter)} style={feedback?{borderColor:correct?"#15803d":"#dc2626",background:correct?"#f0fdf4":"#fff5f5",color:correct?"#166534":"#991b1b",opacity:1}:undefined}>
          <span style={feedback?{flexShrink:0,background:correct?"#15803d":"#dc2626",color:"white"}:undefined}>{option.option_letter}</span>
          <div style={{flex:1,whiteSpace:"pre-wrap"}}><SourceText text={option.option_text}/></div>
          {feedback&&<div style={{display:"flex",alignItems:"center",gap:5,fontSize:12,flexShrink:0}}>{correct?<CheckCircle2 size={16}/>:<XCircle size={16}/>}<div>{correct?"Correta":"Incorreta"}{selected&&<div>Sua resposta</div>}</div></div>}
        </button>;
      })}</div>
      {!feedback?<div style={{marginTop:20}}><button type="button" className="action-button" onClick={()=>void confirmCurrent()} disabled={!answers[question.id]||confirming||submitting||remaining===0}>{confirming?<><LoaderCircle size={15} className="spin"/> Corrigindo…</>:"Responder e corrigir"}</button><p className="panel-kicker" style={{marginTop:10}}>Confirme para ver a correção. Depois, a resposta fica registrada.</p></div>:
      <div style={{marginTop:20,padding:18,borderRadius:12,border:"1px solid var(--line)"}} role="status"><strong>{feedback.isCorrect?"Você acertou!":"Você errou."} Alternativa correta: {feedback.correctLetter}.</strong><div style={{marginTop:6,fontSize:12}}>Gabarito {feedback.keySource==="oficial"?"oficial recebido":"editorial conferido"}.{!feedback.isCorrect&&" Questão salva no caderno de erros."}</div><AnswerExplanation key={question.id} attemptId={attemptId} questionId={question.id}/></div>}
      {primaryPage&&<details style={{marginTop:20}}><summary>Consultar fonte</summary><a href={`/api/materials/${primaryPage.document_id}#page=${primaryPage.page_number}`} target="_blank" rel="noreferrer">Abrir PDF original · página {primaryPage.page_number}</a></details>}
    </section>
    <div className="fixture-actions"><button className="action-button secondary" type="button" disabled={current===0||confirming} onClick={()=>setCurrent(value=>value-1)}><ArrowLeft size={15}/> Anterior</button>{current<items.length-1?<button className="action-button" type="button" disabled={confirming} onClick={()=>setCurrent(value=>value+1)}>Próxima <ArrowRight size={15}/></button>:<button className="action-button" type="button" onClick={submit} disabled={submitting||confirming}><CheckCircle2 size={15}/> Finalizar</button>}</div>
  </main>;
}
