"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { PublicQuestion } from "@/lib/server/internal-questions";

type Exam = { id: string; year: number | null; exam_name: string; source_type: string; booklet_version: number | null };
export function QuestionBank() {
  const [exams, setExams] = useState<Exam[]>([]);
  const [exam, setExam] = useState("");
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const pageSize = 20;
  const [questions, setQuestions] = useState<PublicQuestion[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const router = useRouter();
  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/exams?catalog=practice", { signal: abort.signal }).then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error?.message); return d; }).then(d => { if (!abort.signal.aborted) setExams(d.exams ?? []); }).catch(e => { if (!abort.signal.aborted) setError(e.message || "Falha ao carregar fontes."); });
    return () => abort.abort();
  }, []);
  useEffect(() => {
    const abort = new AbortController(); setLoading(true); setError("");
    const params = new URLSearchParams({ limit: String(pageSize), offset: String(page * pageSize), ...(exam ? { exam_id: exam } : {}), ...(search ? { search } : {}) });
    fetch(`/api/questions?${params}`, { signal: abort.signal }).then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error?.message); return d; }).then(d => { if (!abort.signal.aborted) { setQuestions(d.questions ?? []); setTotal(d.pagination?.total ?? 0); } }).catch(e => { if (!abort.signal.aborted) setError(e.message || "Falha ao carregar questões."); }).finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [exam, page, search]);
  async function practice(questionId: string) {
    setStarting(true); setError("");
    try { const r = await fetch("/api/attempts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "practice", total: 1, question_id: questionId }) }); const d = await r.json(); if (!r.ok) throw new Error(d.error?.message); router.push(`/simulados/${d.attempt.id}`); }
    catch(e) { setError(e instanceof Error ? e.message : "Não foi possível iniciar."); } finally { setStarting(false); }
  }
  return <section className="panel"><div className="panel-header"><h2 className="panel-title">Banco privado</h2><span className="badge">{total} questões disponíveis</span></div><label className="form-field"><span className="form-label">Fonte</span><select className="form-input" value={exam} onChange={e => { setExam(e.target.value); setPage(0); }}><option value="">Todas as fontes</option>{exams.map(e => <option key={e.id} value={e.id}>{e.source_type === "apostila" ? e.exam_name : `${e.year ?? "Ano não informado"} · versão ${e.booklet_version ?? "não identificada"}`}</option>)}</select></label><form onSubmit={event => { event.preventDefault(); setSearch(searchDraft.trim()); setPage(0); }} style={{ display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap", marginTop: 12 }}><label className="form-field" style={{ flex: 1 }}><span className="form-label">Buscar questão</span><input className="form-input" value={searchDraft} maxLength={200} onChange={event => setSearchDraft(event.target.value)} placeholder="Palavra do enunciado, fonte ou número" /></label><button className="action-button secondary" type="submit">Buscar</button></form>{error && <p role="alert" className="form-error">{error}</p>}{loading ? <p className="status-note">Carregando questões…</p> : questions.length === 0 ? <p className="status-note">Nenhuma questão elegível neste filtro.</p> : <div className="list-stack">{questions.map(q => <div className="list-item" key={q.id}><span><strong>{q.exam_books.source_type === "apostila" ? q.exam_books.exam_name : `TJ-SP ${q.exam_books.year}`} · questão {q.question_number}</strong><small style={{ display: "block", color: "var(--muted)", marginTop: 4 }}>{q.exam_books.source_type === "apostila" ? "Apostila · gabarito editorial conferido" : `Versão ${q.exam_books.booklet_version} · fonte original preservada`} · página {q.source_page_number}</small><small style={{ display: "block", marginTop: 6 }}>{q.stem.length > 220 ? `${q.stem.slice(0, 220)}…` : q.stem}</small></span><button className="action-button secondary" disabled={starting} onClick={() => void practice(q.id)}>Resolver</button></div>)}</div>}<p className="status-note" aria-live="polite">{loading ? "Consultando o catálogo…" : total > 0 ? `Página ${page + 1} de ${Math.ceil(total / pageSize)} · ${questions.length} questões nesta página de ${total} encontradas.` : "Nenhuma questão encontrada."}</p><div style={{ display: "flex", gap: 12, marginTop: 18 }}><button className="action-button secondary" disabled={loading || page === 0} onClick={() => setPage(p => p - 1)}>Anterior</button><button className="action-button secondary" disabled={loading || (page + 1) * pageSize >= total} onClick={() => setPage(p => p + 1)}>Próxima</button></div></section>;
}
