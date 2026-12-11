"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { filterLessons, formatLessonDuration, type Lesson } from "@/lib/lesson-catalog";

export function LessonCatalog({ lessons, initialQuery = "" }: { lessons: Lesson[]; initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [discipline, setDiscipline] = useState("");
  const [duration, setDuration] = useState("all");
  const disciplines = [...new Map(lessons.map(lesson => [lesson.disciplineId ?? "geral", lesson.discipline])).entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  const filtered = filterLessons(lessons, query, discipline, duration);
  const hasFilters = Boolean(query || discipline || duration !== "all");
  const verified = filtered.filter(lesson => lesson.verified);
  const complementary = filtered.filter(lesson => ["channel", "playlist", "intro"].includes(lesson.reviewStatus ?? ""));
  const restricted = filtered.filter(lesson => ["private", "members", "incomplete"].includes(lesson.reviewStatus ?? ""));
  const pending = filtered.filter(lesson => !lesson.verified && (!lesson.reviewStatus || lesson.reviewStatus === "pending"));
  const verifiedTotal = lessons.filter(lesson => lesson.verified).length;
  const pendingTotal = lessons.filter(lesson => !lesson.verified && (!lesson.reviewStatus || lesson.reviewStatus === "pending")).length;
  const complementaryTotal = lessons.filter(lesson => ["channel", "playlist", "intro"].includes(lesson.reviewStatus ?? "")).length;
  const restrictedTotal = lessons.filter(lesson => ["private", "members", "incomplete"].includes(lesson.reviewStatus ?? "")).length;
  const reviewedTotal = lessons.filter(lesson => lesson.reviewedAt).length;
  const reviewDate = (value?: string | null) => value ? value.split("-").reverse().join("/") : null;
  const labels = { channel: "Canal conferido", playlist: "Playlist conferida", intro: "Vídeo introdutório", private: "Vídeo privado", members: "Exclusivo para membros", incomplete: "Conferência inconclusiva", pending: "Pendente de conferência", video: "Link conferido" };

  return <>
    <section className="panel" style={{ marginTop: 24 }} aria-labelledby="lesson-catalog-title">
      <div className="panel-header"><div><h2 className="panel-title" id="lesson-catalog-title">Aulas para estudar</h2><p className="panel-kicker">{verifiedTotal} aula(s) com link conferido. A abertura acontece no YouTube.</p>{reviewedTotal > 0 && <p className="form-note">{reviewedTotal} registro(s) recebidos com conferência concluída. Canais, materiais introdutórios e restrições de acesso aparecem abaixo.</p>}</div></div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "end" }}>
        <label className="form-field" style={{ flex: "2 1 260px", marginTop: 0 }}><span className="form-label">Buscar aula, matéria ou canal</span><input className="form-input" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Ex.: português, redação, NEAF" /></label>
        <label className="form-field" style={{ flex: "1 1 220px", marginTop: 0 }}><span className="form-label">Matéria</span><select className="form-input" value={discipline} onChange={event => setDiscipline(event.target.value)}><option value="">Todas as matérias</option>{disciplines.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label className="form-field" style={{ flex: "1 1 180px", marginTop: 0 }}><span className="form-label">Duração</span><select className="form-input" value={duration} onChange={event => setDuration(event.target.value)}><option value="all">Todas as durações</option><option value="one-to-two-hours">De 1 a 2 horas</option></select></label>
        {hasFilters && <button className="action-button secondary" type="button" onClick={() => { setQuery(""); setDiscipline(""); setDuration("all"); }}>Limpar filtros</button>}
      </div>
      <p className="form-note" role="status">{verified.length} aula(s) encontrada(s){hasFilters ? " com os filtros atuais" : ""}.</p>
      {verified.length ? <div className="list-stack">{verified.map(lesson => <article className="list-item" key={lesson.id} style={{ flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 260px" }}><strong>{lesson.title}</strong><p className="panel-kicker">Matéria: {lesson.discipline} · Professor/canal: {lesson.professor}</p><span className="badge">Link conferido</span>{formatLessonDuration(lesson.durationSeconds) && <span className="badge" style={{ marginLeft: 8 }}>Duração: {formatLessonDuration(lesson.durationSeconds)}</span>}{lesson.reviewNote && <p className="form-note">{lesson.reviewNote} {lesson.reviewedAt && `Conferido em ${reviewDate(lesson.reviewedAt)}.`}</p>}</div>
        <a className="action-button secondary" href={lesson.url!} target="_blank" rel="noopener noreferrer" aria-label={`Abrir aula externa: ${lesson.title}`}>Abrir aula externa <ExternalLink size={15} aria-hidden="true" /></a>
      </article>)}</div> : <p className="empty-state-copy">{verifiedTotal ? "Nenhuma aula corresponde à busca. Altere os filtros para ver outras aulas." : "Ainda não há aulas com links conferidos neste catálogo."}</p>}
      <p className="form-note">A conferência consulta os metadados e a disponibilidade pública; não equivale a assistir à gravação integralmente. A disponibilidade pode mudar e o conteúdo jurídico deve ser comparado ao edital e às fontes oficiais.</p>
    </section>
    {complementaryTotal > 0 && <section className="panel" style={{ marginTop: 18 }} aria-labelledby="complementary-lessons-title">
      <h2 className="panel-title" id="complementary-lessons-title">Canais e materiais complementares ({complementaryTotal})</h2>
      <p className="form-note">Estes links recebidos foram conferidos e identificados como canal, coleção ou apresentação de uma série.</p>
      <div className="list-stack">{complementary.map(lesson => <article className="list-item" key={lesson.id} style={{ flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 260px" }}><strong>{lesson.title}</strong><p className="panel-kicker">Matéria: {lesson.discipline} · Professor/canal: {lesson.professor}</p><span className="badge">{labels[lesson.reviewStatus ?? "pending"]}</span>{formatLessonDuration(lesson.durationSeconds) && <span className="badge" style={{ marginLeft: 8 }}>Duração: {formatLessonDuration(lesson.durationSeconds)}</span>}<p className="form-note">{lesson.reviewNote} {lesson.reviewedAt && `Conferido em ${reviewDate(lesson.reviewedAt)}.`}</p></div>
        {lesson.url && <a className="action-button secondary" href={lesson.url} target="_blank" rel="noopener noreferrer">{lesson.reviewStatus === "channel" ? "Abrir canal" : lesson.reviewStatus === "playlist" ? "Abrir playlist" : "Abrir apresentação"} <ExternalLink size={15} aria-hidden="true" /></a>}
      </article>)}</div>
      {!complementary.length && <p className="empty-state-copy">Nenhum material complementar corresponde aos filtros.</p>}
    </section>}
    {restrictedTotal > 0 && <details className="panel" style={{ marginTop: 18 }}>
      <summary className="form-label">Registros conferidos com restrição de acesso ({restrictedTotal})</summary>
      <p className="form-note">A consulta foi concluída. Os registros foram preservados com o motivo pelo qual não aparecem nas aulas gratuitas.</p>
      <div className="list-stack">{restricted.map(lesson => <article className="list-item" key={lesson.id}><div><strong>{lesson.title}</strong><p className="panel-kicker">Matéria informada: {lesson.discipline} · Professor/canal: {lesson.professor}</p><span className="badge">{labels[lesson.reviewStatus ?? "incomplete"]}</span><p className="form-note">{lesson.reviewNote} {lesson.reviewedAt && `Conferido em ${reviewDate(lesson.reviewedAt)}.`}</p></div></article>)}</div>
      {!restricted.length && <p className="empty-state-copy">Nenhum registro com restrição corresponde aos filtros.</p>}
    </details>}
    {pendingTotal > 0 && <details className="panel" style={{ marginTop: 18 }}>
      <summary className="form-label">Registros recebidos, ainda não conferidos ({pendingTotal})</summary>
      <p className="form-note">Estes registros foram preservados como recebidos. Professor, matéria e disponibilidade ainda aguardam conferência; por isso não há botão para abrir a aula.</p>
      {hasFilters && <p className="panel-kicker">{pending.length} registro(s) nos filtros atuais.</p>}
      <div className="list-stack">{pending.map(lesson => <article className="list-item" key={lesson.id}><div><strong>{lesson.title}</strong><p className="panel-kicker">Matéria informada: {lesson.discipline} · Professor/canal informado: {lesson.professor}</p><span className="badge">Pendente de conferência</span></div></article>)}</div>
      {!pending.length && <p className="empty-state-copy">Nenhum registro pendente corresponde aos filtros.</p>}
    </details>}
  </>;
}
