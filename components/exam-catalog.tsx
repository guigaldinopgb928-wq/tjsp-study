"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";

type SavedAttempt = { id: string; mode: string; question_count: number; answered_count: number; started_at: string };
type Exam = { id: string; year: number | null; booklet_version: number | null; question_count: number; reviewed_question_count: number; ingestion_status: string; answer_match_status: string; available: boolean };

export function ExamCatalog({ initialExams }: { initialExams: Exam[] }) {
  const [exams] = useState<Exam[]>(initialExams);
  const router = useRouter();
  const [attempts, setAttempts] = useState<SavedAttempt[]>([]);
  const [practiceTotal, setPracticeTotal] = useState(20);
  const [starting, setStarting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/attempts?status=em_andamento", { credentials: "include", cache: "no-store", signal: controller.signal }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message ?? "Não foi possível carregar as tentativas salvas.");
      setAttempts(data.attempts ?? []);
    }).catch((reason) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Não foi possível carregar as tentativas salvas."); });
    return () => controller.abort();
  }, []);
  async function createAttempt(payload: { mode: "historical" | "mixed" | "practice"; exam_id?: string; total: number }) {
    const response = await fetch("/api/attempts", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...payload, time_limit_seconds: payload.mode === "mixed" ? 18000 : 0 }) });

    const data = await response.json();
    if (!response.ok) throw new Error(data.error?.message ?? data.message ?? "Não foi possível iniciar o simulado.");
    router.push(`/simulados/${data.attempt.id}`);
  }
  async function startMixed() {
    setStarting("mixed"); setError(null);
    try { await createAttempt({ mode: "mixed", total: 70 }); } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível iniciar o simulado de 70 questões."); setStarting(null); }
  }
  async function startPractice() {
    setStarting("practice"); setError(null);
    try { await createAttempt({ mode: "practice", total: practiceTotal }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível iniciar o treinamento."); setStarting(null); }
  }
  async function start(exam: Exam) {
    setStarting(exam.id); setError(null);
    try { await createAttempt({ mode: "historical", exam_id: exam.id, total: exam.question_count }); } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível iniciar a prova."); setStarting(null); }
  }
  return <section className="panel" aria-labelledby="catalog-title"><div className="panel-header"><div><h2 className="panel-title" id="catalog-title">Provas conectadas</h2><p className="panel-kicker">Questões com conteúdo original preservado e gabarito correspondente entram em uma tentativa.</p></div></div>{attempts.length > 0 && <div className="list-stack">{attempts.map((attempt) => <div className="list-item" key={attempt.id}><span><strong>{attempt.mode === "revisao" ? "Revisão" : attempt.mode === "prova_original" ? "Prova histórica" : "Treino"} em andamento</strong><small style={{ display: "block", color: "var(--muted)", marginTop: 4 }}>{attempt.answered_count} de {attempt.question_count} respostas salvas · {new Date(attempt.started_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</small></span><Link className="action-button secondary" href={`/simulados/${attempt.id}`}>Retomar <ArrowRight size={15} /></Link></div>)}</div>}<div className="simulado-launch"><div><strong>Treinamento aleatório</strong><p>Questões sorteadas entre todas as provas e exercícios de apostilas disponíveis para correção, sem repetir a mesma questão no treino. Sem limite de tempo; você pode sair e retomar a mesma sequência.</p><label className="form-field"><span className="form-label">Quantidade de questões</span><select className="form-input" value={practiceTotal} disabled={starting !== null} onChange={event => setPracticeTotal(Number(event.target.value))}>{[10, 20, 30, 50].map(total => <option key={total} value={total}>{total} questões</option>)}</select></label></div><button className="action-button" type="button" disabled={starting !== null} onClick={startPractice}>{starting === "practice" ? "Preparando treinamento…" : "Começar treinamento"} <ArrowRight size={15} /></button></div><div className="simulado-launch"><div><strong>Simulado TJ-SP · 70 questões</strong><p>70 questões sorteadas e organizadas por disciplina · 5 horas. Português 16, Direito 30, Atualidades 4, Matemática 4, Informática 9 e Raciocínio Lógico 7. No edital 02/2026, as 5 horas incluem também a redação; reserve parte do prazo para escrevê-la.</p></div><button className="action-button" type="button" disabled={starting !== null} onClick={startMixed}>{starting === "mixed" ? "Abrindo simulado…" : "Iniciar simulado"} <ArrowRight size={15} /></button></div>{error && <p className="form-error" role="alert">{error}</p>}<div className="list-stack">{exams.map((exam) => <div className="list-item" key={exam.id}><span><strong>TJ-SP {exam.year}</strong><small style={{ display: "block", color: "var(--muted)", marginTop: 4 }}>{exam.question_count} questões no caderno · {exam.reviewed_question_count} elegíveis · versão {exam.booklet_version ?? "não informada"}</small></span>{exam.available ? <button className="action-button secondary" type="button" disabled={starting !== null} onClick={() => start(exam)}>{starting === exam.id ? "Abrindo…" : "Prova inteira"} <ArrowRight size={15} /></button> : <span className="badge">consultável</span>}</div>)}</div></section>;
}


