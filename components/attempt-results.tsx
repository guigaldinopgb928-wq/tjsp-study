"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, LoaderCircle } from "lucide-react";

type Result = { attempt: { question_count: number; correct_count: number; wrong_count: number; blank_count: number; score_numeric: number }; };
export function AttemptResults({ attemptId }: { attemptId: string }) {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { fetch(`/api/attempts/${attemptId}/results`, { credentials: "include" }).then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data.error?.message ?? "Não foi possível carregar o resultado."); setResult(data); }).catch((reason) => setError(reason instanceof Error ? reason.message : "Não foi possível carregar o resultado.")); }, [attemptId]);
  if (error) return <main className="content"><section className="status-card" role="alert"><h2>Resultado indisponível</h2><p>{error}</p></section></main>;
  if (!result) return <main className="content"><section className="panel"><p className="panel-kicker"><LoaderCircle size={15} className="spin" /> Carregando correção…</p></section></main>;
  const { attempt } = result;
  return <main className="content"><div className="eyebrow">Tentativa corrigida</div><h1 className="page-title">Resultado da tentativa</h1><p className="page-lead">As respostas foram corrigidas com o gabarito validado de cada fonte.</p><section className="stat-grid"><div className="stat-card"><div className="stat-label">Acertos</div><div className="stat-value">{attempt.correct_count}</div><div className="stat-foot">de {attempt.question_count}</div></div><div className="stat-card"><div className="stat-label">Erros</div><div className="stat-value">{attempt.wrong_count}</div><div className="stat-foot">adicionados ao caderno</div></div><div className="stat-card"><div className="stat-label">Em branco</div><div className="stat-value">{attempt.blank_count}</div><div className="stat-foot">sem resposta</div></div><div className="stat-card"><div className="stat-label">Percentual</div><div className="stat-value">{Number(attempt.score_numeric ?? 0).toFixed(1)}%</div><div className="stat-foot">gabaritos validados</div></div></section><Link className="action-button secondary" href="/simulados"><ArrowLeft size={15} /> Voltar às provas</Link></main>;
}

