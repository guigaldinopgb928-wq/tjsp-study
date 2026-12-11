"use client";

import { useEffect, useState } from "react";

type Period = { period: string; limitUsd: number; reservedUsd: number };
type Budget = { enabled: boolean; currency: string; timezone: string; monthly: {period:string;limitUsd:null;reservedUsd:number}; daily: Period };
const dollars = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(value);

export function AiBudgetStatus() {
  const [budget, setBudget] = useState<Budget | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError("");
    void (async () => {
      try {
        const response = await fetch("/api/ai/budget", { cache: "no-store", signal: controller.signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error?.message || "Não foi possível consultar o controle de gastos.");
        if (!controller.signal.aborted) setBudget(result);
      } catch (cause) {
        if (!controller.signal.aborted) { setBudget(null); setError(cause instanceof Error ? cause.message : "Controle de gastos indisponível."); }
      } finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [reload]);
  return <section className="panel" aria-labelledby="ai-budget-title" style={{ marginTop: 24 }}>
    <div className="panel-header"><div><h2 id="ai-budget-title" className="panel-title">Limites de uso da IA</h2><p className="panel-kicker">Um orçamento compartilhado por tutor, redação, mapas, flashcards e explicações.</p></div><button className="action-button secondary" disabled={loading} onClick={() => setReload(value => value + 1)}>Atualizar consumo</button></div>
    {loading && <p role="status">Consultando os limites…</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
    {budget && !loading && <>
      <p className="status-note">{budget.enabled ? "Limite diário ativo para novas gerações da IA. O site continua disponível." : "A IA está pausada. Novas chamadas não serão enviadas."}</p>
      <div className="list-stack">{[{ name: "Hoje", value: budget.daily }].map(({ name, value }) => <div className="list-item" key={name}><span><strong>{name} · limite {dollars(value.limitUsd)}</strong><small style={{ display: "block", color: "var(--ink-muted)" }}>Período {value.period} · {budget.timezone}</small></span><span>{dollars(value.reservedUsd)} reservado · {dollars(Math.max(0, value.limitUsd - value.reservedUsd))} disponível</span></div>)}</div>
      <p className="form-note" style={{ marginTop: 16 }}>O contador começa na ativação desta proteção. As reservas incluem uma margem de segurança e tentativas com erro; podem ser maiores que o gasto efetivo. Estes valores não são créditos comprados nem a fatura da OpenAI.</p>
      <p className="form-note">O limite diário reinicia à meia-noite UTC (21h em São Paulo). Não há teto mensal configurado. Ao faltar orçamento, as funções de IA pausam; biblioteca, questões e correção pelo gabarito continuam disponíveis. O limite vale para chamadas feitas por este aplicativo, não para outros usos da mesma chave.</p>
    </>}
  </section>;
}
