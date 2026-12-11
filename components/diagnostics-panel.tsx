"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, XCircle } from "lucide-react";

type DiagnosticPayload = {
  database_connected: boolean; authenticated: boolean; authorized: boolean; schema_ok: boolean;
  openai_key_configured: boolean; openai_model_configured: boolean; exams_count: number;
  valid_questions_count: number; official_keys_count: number; eligible_mixed_questions_count: number;
  teacher_links_count: number; staged_files_count: number; staged_candidates_count: number; blockers: string[];
};

const initial: DiagnosticPayload = { database_connected: false, authenticated: false, authorized: false, schema_ok: false, openai_key_configured: false, openai_model_configured: false, exams_count: 0, valid_questions_count: 0, official_keys_count: 0, eligible_mixed_questions_count: 0, teacher_links_count: 0, staged_files_count: 0, staged_candidates_count: 0, blockers: ["Diagnóstico ainda não executado."] };

export function DiagnosticsPanel() {
  const [data, setData] = useState<DiagnosticPayload>(initial);
  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiMessage, setAiMessage] = useState("");

  const run = useCallback(async () => {
    setLoading(true);
    try { const response = await fetch("/api/diagnostics", { cache: "no-store" }); setData(await response.json()); }
    catch { setData((current) => ({ ...current, blockers: ["Não foi possível alcançar o endpoint de diagnóstico."] })); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void run(); }, [run]);

  async function testAi() {
    setAiLoading(true); setAiMessage("");
    try { const response = await fetch("/api/ai/health", { method: "POST" }); const body = await response.json(); setAiMessage(body.ok ? `OpenAI respondeu; latência ${body.latency_ms} ms.` : body.blocker ?? "Teste bloqueado."); }
    catch { setAiMessage("Falha de rede ao testar OpenAI."); }
    finally { setAiLoading(false); }
  }

  return <section className="panel" style={{ marginTop: 22 }} aria-labelledby="diagnostics-title">
    <div className="panel-header"><div><h2 className="panel-title" id="diagnostics-title">Diagnóstico do ambiente</h2><p className="panel-kicker">Somente estados e contagens; nenhum gabarito ou segredo é exibido.</p></div><button className="icon-button" type="button" onClick={() => void run()} disabled={loading} aria-label="Reexecutar diagnóstico"><RefreshCw size={16} /></button></div>
    <div className="diagnostic-grid">{[
      ["Banco interno conectado", data.database_connected], ["Sessão interna", data.authenticated], ["Usuário autorizado", data.authorized], ["Schema acessível", data.schema_ok], ["OPENAI_API_KEY", data.openai_key_configured], ["OPENAI_MODEL", data.openai_model_configured],
    ].map(([label, ok]) => <div className="diagnostic-item" key={String(label)}><StatusIcon ok={Boolean(ok)} /><span>{String(label)}</span></div>)}</div>
    <div className="stat-grid diagnostic-stats"><Metric label="Provas publicadas" value={data.exams_count} /><Metric label="Questões válidas" value={data.valid_questions_count} /><Metric label="Gabaritos" value={data.official_keys_count} /><Metric label="Elegíveis para misto" value={data.eligible_mixed_questions_count} /><Metric label="Arquivos em staging" value={data.staged_files_count} /><Metric label="Candidatas em staging" value={data.staged_candidates_count} /><Metric label="Aulas cadastradas" value={data.teacher_links_count} /></div>
    {data.exams_count === 0 && <p className="panel-kicker" style={{ marginTop: 14 }}>Nenhuma prova real foi confirmada. Se a flag estiver habilitada, use o <a href="/teste-tecnico" style={{ color: "var(--red)", fontWeight: 750 }}>modo de teste técnico isolado</a>; ele não altera estatísticas reais.</p>}
    {data.blockers.length > 0 && <div className="diagnostic-blockers"><strong>Bloqueios atuais</strong><ul>{data.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul></div>}
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginTop: 18 }}><button className="action-button secondary" type="button" onClick={() => void testAi()} disabled={aiLoading}>{aiLoading ? "Testando..." : "Testar OpenAI explicitamente"}</button>{aiMessage && <span className="panel-kicker" role="status">{aiMessage}</span>}</div>
  </section>;
}

function StatusIcon({ ok }: { ok: boolean }) { return ok ? <CheckCircle2 size={16} color="var(--positive)" aria-label="OK" /> : <XCircle size={16} color="var(--negative)" aria-label="Bloqueado" />; }
function Metric({ label, value }: { label: string; value: number }) { return <div className="stat-card"><div className="stat-label">{label}</div><div className="stat-value">{value}</div></div>; }
