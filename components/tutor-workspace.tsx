"use client";

import { useEffect, useId, useRef, useState } from "react";
import { publishStudyContext } from "@/lib/study-activity-client";
import type { TutorMessage, TutorThread } from "@/lib/learning-types";

type Props = { errorId?: string; initialThreadId?: string; initialQuestion?: string };
export function TutorWorkspace({ errorId, initialThreadId, initialQuestion }: Props) {
  const [threads, setThreads] = useState<TutorThread[]>([]);
  const [threadId, setThreadId] = useState("");
  const [messages, setMessages] = useState<TutorMessage[]>([]);
  const [question, setQuestion] = useState(initialQuestion?.slice(0,3000) || (errorId ? "Explique esta questão de um jeito simples. Onde errei e como posso resolver da próxima vez?" : ""));
  const [pendingQuestion, setPendingQuestion] = useState("");
  const [sourcesOnly, setSourcesOnly] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const questionId = useId();
  const chatRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    publishStudyContext({subject:"",topic:"",label:"Conversa com o tutor"});
    async function load() {
      try {
        const response = await fetch(`/api/tutor${errorId ? `?errorId=${errorId}` : ""}`, { signal: controller.signal, cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message ?? "Não foi possível abrir o tutor.");
        setThreads(data.threads); setConfigured(data.aiConfigured);
        const latest = initialThreadId || (errorId ? data.threads[0]?.id : undefined);
        if (latest) {
          const opened = await fetch(`/api/tutor?threadId=${latest}`, { signal: controller.signal, cache: "no-store" });
          const history = await opened.json();
          if (!opened.ok) throw new Error(history.error?.message ?? "Conversa indisponível.");
          if (controller.signal.aborted) return;
          setThreadId(latest); setMessages(history.messages);
          publishStudyContext({subject:"",topic:(data.threads as TutorThread[]).find(thread=>thread.id===latest)?.title??"Conversa salva",label:"Conversa com o tutor"});
          if (errorId) setQuestion("");
        }
      } catch (reason) { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Tutor indisponível."); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load(); return () => controller.abort();
  }, [errorId, initialThreadId]);
  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [messages, pendingQuestion]);
  async function openThread(id: string) {
    setBusy(true); setError(null);
    try {
      const response = await fetch(`/api/tutor?threadId=${id}`, { cache: "no-store" });
      const data = await response.json(); if (!response.ok) throw new Error(data.error?.message);
      setThreadId(id); setMessages(data.messages); setQuestion("");
      publishStudyContext({subject:"",topic:threads.find(thread=>thread.id===id)?.title??"Conversa salva",label:"Conversa com o tutor"});
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Conversa indisponível."); }
    finally { setBusy(false); }
  }
  async function ask(event: React.FormEvent) {
    event.preventDefault(); const sentQuestion = question.trim();
    if (busy || loading || sentQuestion.length < 3) return;
    publishStudyContext({subject:"",topic:sentQuestion.slice(0,180),label:"Conversa com o tutor"});
    setBusy(true); setError(null); setPendingQuestion(sentQuestion); setQuestion("");
    try {
      const response = await fetch("/api/tutor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ threadId: threadId || undefined, errorId, question: sentQuestion, sourcesOnly }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error?.message ?? "Não foi possível enviar a pergunta.");
      setThreadId(data.threadId); setMessages(data.messages); setConfigured(data.aiConfigured);
      setThreads((current) => [{ id: data.threadId, title: current.find((thread) => thread.id === data.threadId)?.title ?? sentQuestion.slice(0, 180), updated_at: new Date().toISOString() }, ...current.filter((thread) => thread.id !== data.threadId)]);
    } catch (reason) { setQuestion(sentQuestion); setError(reason instanceof Error ? reason.message : "Tutor indisponível."); }
    finally { setPendingQuestion(""); setBusy(false); }
  }
  return <section className="panel" aria-label={errorId ? "Tutor desta questão" : "Chat com o tutor"} style={{ marginTop: 18, minWidth: 0 }}>
    <div className="panel-header"><div><h2 className="panel-title">{errorId ? "Vamos entender esta questão" : "Converse com seu tutor"}</h2><p className="panel-kicker">{errorId ? "A questão, sua resposta e o gabarito já acompanham a conversa." : "Escreva abaixo. Sua pergunta e a resposta aparecem nesta conversa."}</p></div></div>
    <div ref={chatRef} role="log" aria-label="Mensagens da conversa" aria-live="polite" aria-busy={busy || loading} tabIndex={0} style={{ maxHeight: "min(54vh, 560px)", minHeight: 110, overflowY: "auto", overflowWrap: "anywhere", display: "grid", gap: 12, padding: "4px 2px 14px" }}>
      {loading && <p role="status">Abrindo conversa…</p>}
      {!loading && !messages.length && !pendingQuestion && <article className="map-node"><strong>Tutor</strong><p>{errorId ? "Podemos rever a matéria passo a passo e entender por que a resposta está errada. Envie a pergunta abaixo para começar." : "Qual matéria você quer entender? Posso explicar uma regra, resolver um exemplo com você ou ajudar a revisar um erro."}</p></article>}
      {messages.map((message) => <article className="map-node" key={message.id} style={{ marginLeft: message.role === "user" ? "8%" : 0, marginRight: message.role === "assistant" ? "4%" : 0, borderLeftColor: message.role === "user" ? "var(--ink-muted)" : "var(--red)" }}><strong>{message.role === "user" ? "Você" : message.kind === "sources_only" ? "Tutor · consulta às fontes" : "Tutor"}</strong><p style={{ whiteSpace: "pre-wrap" }}>{message.body}</p>{message.citations.length > 0 && <details><summary>Consultar {message.citations.length} fonte(s)</summary>{message.citations.map((citation) => <div key={citation.id}><a href={citation.href} target="_blank" rel="noreferrer">[{citation.id}] {citation.title} · página {citation.page}</a><p style={{ whiteSpace: "pre-wrap" }}>{citation.excerpt}</p></div>)}</details>}</article>)}
      {pendingQuestion && <><article className="map-node" style={{ marginLeft: "8%" }}><strong>Você</strong><p style={{ whiteSpace: "pre-wrap" }}>{pendingQuestion}</p></article><p role="status">Tutor consultando suas fontes e preparando a explicação…</p></>}
    </div>
    {error && <p className="form-error" role="alert">{error} Sua pergunta continua no campo abaixo.</p>}
    {configured === false && <p className="status-note">A geração de respostas está indisponível. Você ainda pode consultar trechos do material.</p>}
    <form onSubmit={ask}><label className="field-label" htmlFor={questionId}>{messages.length ? "Continue a conversa" : "Sua dúvida"}</label><textarea id={questionId} className="text-area" rows={3} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ex.: Não entendi. Pode explicar de um jeito mais simples?" minLength={3} maxLength={3000} required disabled={busy || loading} />
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10 }}><button className="action-button" type="submit" disabled={busy || loading || question.trim().length < 3}>{busy ? "Respondendo…" : sourcesOnly ? "Buscar trechos" : "Enviar ao tutor"}</button><button type="button" className="action-button secondary" disabled={busy || loading} onClick={() => { setThreadId(""); setMessages([]); setQuestion(""); setError(null); publishStudyContext({subject:"",topic:"",label:"Conversa com o tutor"}); }}>Nova conversa</button></div>
      <details style={{ marginTop: 12 }}><summary>Opções de consulta</summary><label className="field-label"><input type="checkbox" checked={sourcesOnly} onChange={(event) => setSourcesOnly(event.target.checked)} disabled={busy || loading} /> Buscar somente trechos, sem gerar explicação</label></details>
    </form>
    {!!threads.length && <details style={{ marginTop: 16 }}><summary>Conversas salvas ({threads.length})</summary><div className="list-stack">{threads.map((thread) => <button className="fixture-option" type="button" key={thread.id} disabled={busy || loading} aria-pressed={thread.id === threadId} onClick={() => openThread(thread.id)}>{thread.title}</button>)}</div></details>}
    {errorId && threadId && <p><a href={`/tutor?threadId=${threadId}`}>Abrir esta conversa no tutor</a></p>}
    <p className="panel-kicker" style={{ marginTop: 14 }}>Explicações de IA para estudo. Confira as páginas citadas; elas não substituem o gabarito ou a correção oficial.</p>
  </section>;
}
