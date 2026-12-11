"use client";

import { useEffect, useState } from "react";
import type { RadarSnapshot } from "@/lib/learning-types";

export function RadarPanel() {
  const [data, setData] = useState<RadarSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [subject, setSubject] = useState("Português");
  const [theme, setTheme] = useState("");
  useEffect(() => { const controller = new AbortController(); fetch("/api/radar", { signal: controller.signal, cache: "no-store" }).then(async response => { const result = await response.json(); if (!response.ok) throw new Error(result.error?.message ?? "Radar indisponível."); if (!controller.signal.aborted) setData(result); }).catch(reason => { if (!controller.signal.aborted) setError(reason.message); }); return () => controller.abort(); }, []);
  if (error) return <section className="status-card" role="alert"><h2>Radar indisponível</h2><p>{error}</p></section>;
  if (!data) return <section className="status-card" role="status"><p>Analisando os temas das provas e do edital…</p></section>;
  const selected = data.subjects.find(item => item.name === subject) ?? data.subjects[0];
  const topics = selected?.topics.filter(item => !theme || item.id === theme) ?? [];
  const identified = selected?.topics.filter(item => item.questionCount > 0) ?? [];
  const weaknesses = selected?.topics.filter(item => item.responses > item.correct).sort((a, b) => (b.responses - b.correct) - (a.responses - a.correct)) ?? [];
  return <>
    <section className="status-card"><h2>O que foi cobrado nas provas disponíveis</h2><p>{data.totalQuestions} questões em {data.totalExams} cadernos: {data.years.map(item => item.year).join(", ") || "nenhum ano validado"}. Foram identificados indícios explícitos de temas em {data.topicIdentifiedQuestions} questões.</p><p>A matéria vem da seção original da prova. Os temas são identificados automaticamente por expressões no enunciado, com exemplos para conferência. Uma questão pode tratar de vários temas; os percentuais não somam 100%. A identificação ainda é parcial e não prevê a próxima prova.</p>{data.excludedQuestions > 0 && <p role="status">{data.excludedQuestions} registros ficaram fora da análise porque a fonte ou a transcrição disponível não corresponde à versão analisada.</p>}</section>
    <section className="panel fixture-panel">
      <div className="panel-header"><div><h2 className="panel-title">Radar por matéria</h2><p className="panel-kicker">Compare o histórico identificado com todos os temas do edital cadastrado.</p></div></div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, marginBottom: 24 }}>
        <label className="form-field"><span className="form-label">Matéria do radar</span><select className="form-input" value={selected?.name ?? ""} onChange={event => { setSubject(event.target.value); setTheme(""); }}>{data.subjects.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}</select></label>
        <label className="form-field"><span className="form-label">Tema do radar</span><select className="form-input" value={theme} onChange={event => setTheme(event.target.value)}><option value="">Todos os temas desta matéria</option>{selected?.topics.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      </div>
      {selected && <>
        <h3 className="panel-title">{selected.name}</h3>
        <p>{selected.topics.length} temas do edital · {selected.questionCount} questões na amostra{selected.combinedSection ? " (inclui seção conjunta de Atualidades e Direitos das Pessoas com Deficiência)" : ""}.</p>
        {selected.combinedSection && <p className="form-note">O denominador e o desempenho incluem a seção conjunta original, pois ela não separa as duas matérias. Esses totais se sobrepõem entre os dois filtros e não devem ser somados.</p>}
        {identified.length > 0 ? <p><strong>Mais identificados no enunciado:</strong> {identified.slice(0, 5).map(item => `${item.name} (${item.questionCount})`).join("; ")}. Use como ponto de partida para revisar, mantendo os demais itens do edital no seu plano.</p> : <p className="status-note">Ainda não há temas identificados com segurança nesta matéria. O conteúdo do edital continua listado abaixo; ausência de identificação não significa que o tema nunca caiu.</p>}
        <details style={{ margin: "20px 0" }}><summary>Ver a amostra desta matéria por ano</summary><ul>{selected.years.map(item => <li key={item.year}>{item.year}: {item.questions} questões</li>)}</ul></details>
        <div className="list-stack">{topics.map(topic => <article className="list-item" key={topic.id} style={{ display: "block" }}>
          <h3 className="panel-title">{topic.name}</h3>
          <p>{topic.questionCount ? `${topic.questionCount}/${selected.questionCount} questões da amostra (${topic.frequencyPercent}%) com indício deste tema.` : "Sem identificação nesta análise; não equivale a ausência nas provas."}</p>
          {topic.questionCount > 0 && <p className="panel-kicker">Por ano: {topic.years.filter(item => item.questions).map(item => `${item.year}: ${item.questions}`).join(" · ")}</p>}
          <details style={{ marginTop: 12 }}><summary>O que o edital exige · {topic.syllabusRef}</summary><p style={{ whiteSpace: "pre-wrap" }}>{topic.syllabusExcerpt}</p><a href={topic.syllabusHref} target="_blank" rel="noreferrer">Conferir trecho no edital</a></details>
          {topic.examples.length > 0 && <details style={{ marginTop: 12 }}><summary>Como o tema aparece nas questões · exemplos</summary><p className="form-note">Trechos do enunciado usados na identificação, com acentos e espaços normalizados para a busca. Confira o contexto na prova original.</p><ul>{topic.examples.map(example => <li key={`${example.year}:${example.number}`} style={{ marginBottom: 16 }}><a href={example.href} target="_blank" rel="noreferrer">Prova {example.year} · questão {example.number} · página {example.page}</a><p>“…{example.evidence}…”</p></li>)}</ul></details>}
          <p style={{ marginTop: 16 }}><a className="action-button secondary" href={`/aulas?busca=${encodeURIComponent(`${selected.name} ${topic.name}`)}`}>Buscar aula deste tema</a></p>
        </article>)}</div>
      </>}
    </section>
    {selected && <section className="panel fixture-panel"><h2 className="panel-title">Sua revisão em {selected.name}</h2><p className="panel-kicker">Somente suas respostas confirmadas às questões desta amostra, incluindo tentativas em andamento e repetições.</p><p>{selected.responses ? `${selected.correct}/${selected.responses} acertos (${selected.accuracyPercent}%).` : "Ainda não há respostas confirmadas nesta amostra."}</p>{weaknesses.length > 0 && <><h3 className="panel-title">Temas para retomar pelos seus erros</h3><ul>{weaknesses.map(topic => <li key={topic.id}>{topic.name}: {topic.responses - topic.correct} erro(s) em {topic.responses} resposta(s)</li>)}</ul><p className="form-note">Uma resposta pode estar associada a mais de um tema.</p></>}<a className="action-button secondary" href="/caderno-de-erros">Revisar no caderno de erros</a><p className="form-note">O desempenho completo, incluindo apostilas e outros exercícios, está em <a href="/desempenho">Meu desempenho</a>.</p></section>}
    <section className="status-card"><h2>Edital de referência</h2>{data.edital.map(document => <p key={document.id}><a href={`/api/materials/${document.id}`} target="_blank" rel="noreferrer">{document.title}</a></p>)}<p>Os cadernos históricos podem cobrar regras e versões de programas diferentes das exigidas no edital atual. Confira o recorte do edital ao estudar cada tema.</p></section>
  </>;
}
