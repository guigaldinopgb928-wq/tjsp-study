"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock3, RotateCcw, ShieldAlert } from "lucide-react";

const STORAGE_KEY = "tjsp-study.technical-fixture.v1";
type FixtureQuestion = { id: string; stem: string; options: string[]; correct: string };
const QUESTIONS: FixtureQuestion[] = [
  { id: "fixture-1", stem: "APENAS TESTE TÉCNICO — Qual alternativa representa a primeira letra do alfabeto?", options: ["A", "B", "C", "D", "E"], correct: "A" },
  { id: "fixture-2", stem: "APENAS TESTE TÉCNICO — Qual número vem depois de 2?", options: ["1", "2", "3", "4", "5"], correct: "3" },
  { id: "fixture-3", stem: "APENAS TESTE TÉCNICO — Qual opção é explicitamente identificada como teste?", options: ["Produção", "Oficial", "Vunesp", "APENAS TESTE TÉCNICO", "Importada"], correct: "APENAS TESTE TÉCNICO" },
];

type Answers = Record<string, string>;
type Saved = { answers: Answers; current: number; startedAt: number | null; elapsed: number; submitted: boolean };
const empty: Saved = { answers: {}, current: 0, startedAt: null, elapsed: 0, submitted: false };

export function TechnicalFixtureExam({ enabled }: { enabled: boolean }) {
  const [state, setState] = useState<Saved>(empty);
  const [hydrated, setHydrated] = useState(false);
  const [, tick] = useState(0);

  useEffect(() => {
    if (!enabled) { setHydrated(true); return; }
    try { const saved = window.localStorage.getItem(STORAGE_KEY); if (saved) setState({ ...empty, ...JSON.parse(saved) }); } catch { /* fixture local não impede o estudo real */ }
    setHydrated(true);
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !hydrated) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [enabled, hydrated, state]);

  useEffect(() => {
    if (!state.startedAt || state.submitted) return;
    const timer = window.setInterval(() => tick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [state.startedAt, state.submitted]);

  const elapsed = state.startedAt && !state.submitted ? state.elapsed + Math.floor((Date.now() - state.startedAt) / 1000) : state.elapsed;
  const question = QUESTIONS[state.current];
  const score = useMemo(() => QUESTIONS.reduce((total, item) => total + (state.answers[item.id] === item.correct ? 1 : 0), 0), [state.answers]);

  if (!enabled) return <section className="status-card"><ShieldAlert size={19} color="var(--warning)" /><h2 style={{ marginTop: 12 }}>Modo de teste técnico desativado</h2><p>Defina <code>ENABLE_TEST_FIXTURES=true</code> no ambiente de desenvolvimento para habilitar três questões isoladas. Elas nunca entram nas métricas reais.</p></section>;
  if (!hydrated) return <section className="panel"><p className="panel-kicker">Carregando o estado local do teste...</p></section>;

  function start() { setState((current) => current.startedAt ? current : { ...current, startedAt: Date.now() }); }
  function choose(value: string) { if (!state.submitted) { start(); setState((current) => ({ ...current, answers: { ...current.answers, [question.id]: value } })); } }
  function finish() { setState((current) => ({ ...current, elapsed: current.elapsed + (current.startedAt ? Math.floor((Date.now() - current.startedAt) / 1000) : 0), submitted: true })); }
  function reset() { setState(empty); window.localStorage.removeItem(STORAGE_KEY); }

  return <section className="panel fixture-panel" aria-labelledby="fixture-title"><div className="panel-header"><div><div className="eyebrow">APENAS TESTE TÉCNICO · ISOLADO</div><h2 className="panel-title" id="fixture-title">Fluxo de prova sem dados reais</h2><p className="panel-kicker">Nada aqui é TJ-SP/Vunesp. O gabarito desta fixture é separado e não alimenta estatísticas, erros ou revisões.</p></div><div className="fixture-timer"><Clock3 size={15} /> {formatTime(elapsed)}</div></div>{state.submitted ? <div className="fixture-result"><CheckCircle2 size={22} color="var(--positive)" /><strong>Teste finalizado: {score}/{QUESTIONS.length}</strong><p>Correção técnica concluída localmente. O banco interno ainda precisa de prova real validada antes de liberar o simulado.</p><button className="action-button secondary" type="button" onClick={reset}><RotateCcw size={15} /> Reiniciar teste</button></div> : <><div className="fixture-progress">Questão {state.current + 1} de {QUESTIONS.length}<span>{Object.keys(state.answers).length} respondida(s)</span></div><h3 className="fixture-stem">{question.stem}</h3><div className="fixture-options">{question.options.map((option) => <button className={`fixture-option ${state.answers[question.id] === option ? "selected" : ""}`} key={option} type="button" onClick={() => choose(option)}><span>{String.fromCharCode(65 + question.options.indexOf(option))}</span>{option}</button>)}</div><div className="fixture-actions"><button className="action-button secondary" type="button" disabled={state.current === 0} onClick={() => setState((current) => ({ ...current, current: current.current - 1 }))}>Anterior</button>{state.current < QUESTIONS.length - 1 ? <button className="action-button" type="button" onClick={() => { start(); setState((current) => ({ ...current, current: current.current + 1 })); }}>Próxima</button> : <button className="action-button" type="button" onClick={finish}>Finalizar teste</button>}</div></>}</section>;
}

function formatTime(seconds: number) { const minutes = Math.floor(seconds / 60).toString().padStart(2, "0"); const remainder = (seconds % 60).toString().padStart(2, "0"); return `${minutes}:${remainder}`; }
