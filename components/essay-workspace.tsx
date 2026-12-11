"use client";

import { useEffect, useRef, useState } from "react";
import type { EssayFeedback, EssaySummary, EssayVersion, RubricSummary } from "@/lib/learning-types";

async function jsonRequest(url: string, body?: unknown) {
  const response = await fetch(url, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message ?? "Não foi possível acessar a redação.");
  return data;
}

export function EssayWorkspace() {
  const textArea = useRef<HTMLTextAreaElement>(null);
  const [essays, setEssays] = useState<EssaySummary[]>([]);
  const [rubrics, setRubrics] = useState<RubricSummary[]>([]);
  const [versions, setVersions] = useState<EssayVersion[]>([]);
  const [feedback, setFeedback] = useState<EssayFeedback[]>([]);
  const [essayId, setEssayId] = useState("");
  const [versionId, setVersionId] = useState("");
  const [rubricId, setRubricId] = useState("");
  const [title, setTitle] = useState("");
  const [theme, setTheme] = useState("");
  const [text, setText] = useState("");
  const [configured, setConfigured] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const selectedVersion = versions.find((version) => version.id === versionId);
  const dirty = selectedVersion ? text !== selectedVersion.essay_text : Boolean(text || title || theme);
  const selectedFeedback = feedback.filter((item) => item.version_id === versionId);
  useEffect(() => {
    let cancelled = false;
    jsonRequest("/api/essays").then((data) => { if (!cancelled) { setEssays(data.essays); setRubrics(data.rubrics); setConfigured(data.aiConfigured); setRubricId(data.rubrics[0]?.id ?? ""); } }).catch((reason) => { if (!cancelled) setError(reason.message); });
    return () => { cancelled = true; };
  }, []);
  async function readEssay(id: string, preferredVersion?: string) {
    const data = await jsonRequest(`/api/essays/${id}`);
    const current = data.versions.find((version: EssayVersion) => version.id === preferredVersion) ?? data.versions[0];
    setEssayId(id); setTitle(data.essay.prompt_title); setTheme(data.essay.theme ?? ""); setVersions(data.versions); setFeedback(data.feedback); setVersionId(current?.id ?? ""); setText(current?.essay_text ?? "");
  }
  function allowDiscard() { return !dirty || window.confirm("Descartar as alterações ainda não salvas no editor?"); }
  async function openEssay(id: string) {
    if (!allowDiscard()) return;
    setBusy(true); setError(null); setNotice("");
    try { await readEssay(id); } catch (reason) { setError(reason instanceof Error ? reason.message : "Redação indisponível."); } finally { setBusy(false); }
  }
  function newEssay() { if (!allowDiscard()) return; setEssayId(""); setVersionId(""); setVersions([]); setFeedback([]); setTitle(""); setTheme(""); setText(""); setError(null); setNotice(""); }
  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(null); setNotice("");
    try {
      const result = essayId ? await jsonRequest(`/api/essays/${essayId}`, { text, baseVersionId: versions[0]?.id }) : await jsonRequest("/api/essays", { title, theme, text });
      const id = essayId || result.id;
      await readEssay(id, result.versionId);
      const listing = await jsonRequest("/api/essays"); setEssays(listing.essays);
      setNotice(result.unchanged ? "O texto já estava salvo." : "Versão salva. O original e as versões anteriores foram preservados.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível salvar."); } finally { setBusy(false); }
  }
  async function correct() {
    setBusy(true); setError(null); setNotice("");
    try { await jsonRequest(`/api/essays/${essayId}/feedback`, { versionId, rubricId }); await readEssay(essayId, versionId); setNotice("Estimativa de IA salva para esta versão. Não é uma nota oficial."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Correção indisponível."); } finally { setBusy(false); }
  }
  function locate(start?: number, end?: number) {
    if (start === undefined || end === undefined || dirty) return;
    // Textareas normalize CRLF. Stored versions retain the exact original text and offsets.
    const displayOffset = (offset: number) => text.slice(0, offset).replace(/\r\n/gu, "\n").length;
    textArea.current?.focus(); textArea.current?.setSelectionRange(displayOffset(start), displayOffset(end)); textArea.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  const sectionLabels = { introducao: "Introdução", desenvolvimento: "Desenvolvimento", conclusao: "Conclusão", coerencia: "Coerência" };
  return <>
    {!rubrics.length && <section className="status-card"><h2>Rubrica oficial ainda não cadastrada</h2><p>Você já pode escrever e salvar versões. A correção fica disponível após cadastrar os critérios e conferir a fonte do edital. Nenhuma nota será inventada.</p></section>}
    <div className="map-layout"><section className="panel"><div className="panel-header"><div><h2 className="panel-title">Minhas redações</h2><p className="panel-kicker">Cada salvamento preserva uma versão do seu texto no banco privado.</p></div></div><button type="button" className="action-button secondary" disabled={busy} onClick={newEssay}>Nova redação</button><div className="list-stack">{essays.map((essay) => <button key={essay.id} className="fixture-option" type="button" disabled={busy} aria-pressed={essay.id === essayId} onClick={() => openEssay(essay.id)}>{essay.prompt_title} · {essay.version_count} versão(ões)</button>)}</div>
      {versions.length > 0 && <><label className="field-label" htmlFor="essay-version">Histórico de versões</label><select className="text-input" id="essay-version" value={versionId} disabled={busy} onChange={(event) => { if (!allowDiscard()) return; const version = versions.find((item) => item.id === event.target.value); if (version) { setVersionId(version.id); setText(version.essay_text); setNotice(""); } }}>{versions.map((version) => <option key={version.id} value={version.id}>Versão {version.version_number} · {version.word_count} palavras</option>)}</select><p className="panel-kicker">Você pode partir de uma versão antiga; ao salvar, será criada uma nova versão.</p></>}
    </section><section className="panel"><div className="panel-header"><div><h2 className="panel-title">Seu texto</h2><p className="panel-kicker">{text.trim().match(/\S+/g)?.length ?? 0} palavras{dirty ? " · alterações não salvas" : ""}</p></div></div>
      <form onSubmit={save}><label className="field-label" htmlFor="essay-title">Título da proposta</label><input className="text-input" id="essay-title" value={title} onChange={(event) => setTitle(event.target.value)} required minLength={2} maxLength={255} disabled={busy || Boolean(essayId)} /><label className="field-label" htmlFor="essay-theme">Tema</label><input className="text-input" id="essay-theme" value={theme} onChange={(event) => setTheme(event.target.value)} maxLength={255} disabled={busy || Boolean(essayId)} /><label className="field-label" htmlFor="essay-text">Redação</label><textarea ref={textArea} className="text-area" rows={18} id="essay-text" value={text} onChange={(event) => setText(event.target.value)} required maxLength={30000} disabled={busy} /><button className="action-button" type="submit" disabled={busy}>{busy ? "Processando…" : essayId ? "Salvar nova versão" : "Salvar redação"}</button></form>
      {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="status-note" role="status">{notice}</p>}
      {rubrics.length > 0 && <><label className="field-label" htmlFor="essay-rubric">Critérios de correção</label><select id="essay-rubric" className="text-input" value={rubricId} disabled={busy} onChange={(event) => setRubricId(event.target.value)}>{rubrics.map((rubric) => <option value={rubric.id} key={rubric.id}>{rubric.title} · {rubric.version}</option>)}</select><p className="panel-kicker"><a href={`/api/materials/${rubrics.find((rubric) => rubric.id === rubricId)?.source_document_id}#page=${rubrics.find((rubric) => rubric.id === rubricId)?.source_page_start}`} target="_blank" rel="noreferrer">Conferir a fonte dos critérios</a></p>{rubrics.find((rubric) => rubric.id === rubricId)?.scoring_mode === "holistic" && <p className="panel-kicker">Escala de 0 a 40. O edital não publica pesos por critério; a IA estima a nota global e comenta cada critério. A contagem de palavras não equivale às linhas manuscritas.</p>}<button className="action-button secondary" type="button" disabled={busy || !versionId || dirty || !configured} onClick={correct}>Solicitar estimativa de correção</button>{!configured && <p className="status-note">A IA ainda não está configurada.</p>}{dirty && <p className="panel-kicker">Salve as alterações para corrigir esta versão.</p>}</>}
    </section></div>
    {selectedFeedback.map((item) => <section key={item.id} className="panel fixture-panel"><div className="panel-header"><div><h2 className="panel-title">Estimativa não oficial: {item.score_estimate}{item.feedback.max_score ? ` / ${item.feedback.max_score}` : ""}</h2><p className="panel-kicker">Versão {selectedVersion?.version_number} · critérios {item.rubric_version} · revisão de IA</p></div></div><p>{item.feedback.summary}</p><div className="map-nodes">{item.feedback.criteria.map((criterion) => <article className="map-node" key={criterion.criterion_id}><strong>{criterion.criterion_id}{criterion.score !== null ? ` · ${criterion.score}` : ""}</strong><p>{criterion.comment}</p></article>)}{item.feedback.structure?.map((section) => <article className="map-node" key={section.section}><strong>{sectionLabels[section.section]} · {section.status}</strong>{section.quote && <blockquote>{section.quote}</blockquote>}<p>{section.comment}</p>{section.paragraph && <button type="button" className="action-button secondary" disabled={dirty} onClick={() => locate(section.start_offset, section.end_offset)}>Localizar no parágrafo {section.paragraph}</button>}</article>)}{item.feedback.annotations.map((annotation, index) => <article className="map-node" key={index}><strong>{annotation.category ?? "Observação"}{annotation.paragraph ? ` · parágrafo ${annotation.paragraph}` : ""}</strong><blockquote>{annotation.quote}</blockquote><p>{annotation.comment}</p>{annotation.suggestion && <p>Sugestão: {annotation.suggestion}</p>}{annotation.start_offset !== undefined && <button type="button" className="action-button secondary" disabled={dirty} onClick={() => locate(annotation.start_offset, annotation.end_offset)}>Localizar no texto</button>}</article>)}</div><ul>{item.feedback.next_steps.map((step, index) => <li key={index}>{step}</li>)}</ul>{Boolean(item.feedback.limitations?.length) && <details><summary>Limites desta estimativa</summary><ul>{item.feedback.limitations?.map((limit, index) => <li key={index}>{limit}</li>)}</ul></details>}</section>)}
  </>;
}
