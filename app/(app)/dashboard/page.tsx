import { CalendarDays, CheckCircle2, Clock3, Flame, Play, RotateCcw, ShieldCheck, Target } from "lucide-react";
import { PendingModuleState } from "@/components/private-state";
import { KnowledgeTotem } from "@/components/knowledge-totem";
import { getDashboardSnapshot } from "@/lib/study-data";
import {formatStudyTime} from "@/lib/study-time";
import {StudySummaryRefresh} from "@/components/study-summary-refresh";

export default async function DashboardPage() {
  const snapshot = await getDashboardSnapshot();
  const examDays = daysUntilExam(process.env.TJSP_EXAM_DATE ?? "");
  const classifiedResponses = snapshot.disciplines.reduce((total, discipline) => total + discipline.responses, 0);

  return (
    <main className="content">
      <StudySummaryRefresh generatedAt={snapshot.generatedAt}/>
      <div className="dashboard-head"><div><div className="eyebrow">TJ-SP · Vunesp · 2026</div><h1 className="page-title">Sua aprovação começa com consistência.</h1><p className="page-lead">Estude, pratique e transforme seus erros em conhecimento. Cada questão resolvida é um passo em direção ao TJ-SP.</p></div><a className="action-button secondary" href="/plano"><Play size={15} /> Continuar estudando</a></div>

      <section className="hero-card"><div className="hero-copy"><div className="eyebrow">Laboratório pessoal de aprovação</div><h2 className="hero-title">Construa consistência. O resultado acompanha.</h2><p className="hero-lead">{examDays === null ? "A data da próxima prova ainda não está configurada." : `Faltam ${examDays} dias para a data de prova configurada.`} {snapshot.questionsResolved > 0 ? `Você já confirmou ${snapshot.questionsResolved} resposta(s). Continue praticando e revisando seus erros.` : "Confirme sua primeira resposta para acompanhar sua evolução."}</p><div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}><a className="action-button" href="/plano">Configurar meu plano <Target size={16} /></a><a className="action-button secondary" href="/banco-de-questoes">Resolver questões <ShieldCheck size={16} /></a></div></div><KnowledgeTotem /></section>

      <div className="stat-grid">
        <StatCard href="/banco-de-questoes" icon={<Target size={16} />} label="Questões resolvidas" value={snapshot.status === "ready" ? String(snapshot.questionsResolved) : "—"} foot="respostas corrigidas, incluindo repetições" />
        <StatCard href="/desempenho" icon={<ShieldCheck size={16} />} label="Taxa de acertos" value={snapshot.accuracyPercent === null ? "—" : `${snapshot.accuracyPercent}%`} foot={snapshot.accuracyPercent === null ? "ainda sem respostas corrigidas" : `${snapshot.correctAnswers} de ${snapshot.questionsResolved} respostas marcadas`} />
        <StatCard href="/desempenho" icon={<Flame size={16} />} label="Tempo nesta semana" value={snapshot.status === "ready" ? formatStudyTime(snapshot.weeklySeconds) : "—"} foot={`${snapshot.activeDays} dias com estudo ativo registrado`} />
        <StatCard href="/caderno-de-erros" icon={<RotateCcw size={16} />} label="Revisões pendentes" value={snapshot.status === "ready" ? String(snapshot.reviewsDue) : "—"} foot="revisões com vencimento até agora" />
      </div>

      {snapshot.status !== "ready" && <PendingModuleState title="Métricas indisponíveis no momento" description="Não foi possível consultar seus registros. Recarregue a página para tentar novamente." />}

      <div className="panel-grid" style={{ marginTop: 20 }}>
        <section className="panel">
          <div className="panel-header"><div><h2 className="panel-title">Progresso por disciplina</h2><p className="panel-kicker">Acertos sobre respostas marcadas; {classifiedResponses} de {snapshot.questionsResolved} respostas têm disciplina validada. Não representa conclusão do edital.</p></div><CheckCircle2 size={18} color="var(--muted)" /></div>
          {snapshot.disciplines.length > 0 ? <div className="list-stack">{snapshot.disciplines.map((discipline) => <div className="list-item" key={discipline.id}><span>{discipline.name}<small style={{ display: "block", color: "var(--muted)" }}>{discipline.correct} acertos em {discipline.responses} respostas</small></span><span className="badge">{discipline.accuracyPercent}%</span></div>)}</div> : <div className="empty-state"><div className="empty-state-icon"><BookStackIcon /></div><div className="empty-state-title">Ainda sem desempenho por disciplina</div><p className="empty-state-copy">Conclua questões com disciplina validada para acompanhar seus acertos neste painel.</p></div>}
        </section>
        <section className="panel">
          <div className="panel-header"><div><h2 className="panel-title">Próximos passos</h2><p className="panel-kicker">Continue a partir do seu histórico de estudo.</p></div><CalendarDays size={18} color="var(--muted)" /></div>
          <div className="list-stack">
            <Step href="/banco-de-questoes" icon={<Clock3 size={15} />} text={snapshot.questionsResolved ? "Continuar resolvendo questões" : "Resolver seu primeiro treino"} badge={`${snapshot.questionsValidated} disponíveis`} />
            <Step href="/caderno-de-erros" icon={<ShieldCheck size={15} />} text="Revisar o caderno de erros" badge={`${snapshot.reviewsDue} pendentes`} />
            <Step href="/biblioteca" icon={<CheckCircle2 size={15} />} text="Consultar provas e apostilas" badge="biblioteca" />
          </div>
        </section>
      </div>

      <section className="panel" style={{ marginTop: 20 }}>
        <div className="panel-header"><div><h2 className="panel-title">Semana em uma linha</h2><p className="panel-kicker">Tempo ativo registrado no diário desde segunda-feira, no horário de São Paulo.</p></div><CalendarDays size={18} color="var(--muted)" /></div>
        {snapshot.weeklySessions.length > 0 ? <div className="list-stack">{snapshot.weeklySessions.map((day) => <div key={day.date} className="list-item"><span>{formatStudyDate(day.date)} · {day.sessions} sessão(ões)</span><span className="badge">{formatStudyTime(day.seconds)}</span></div>)}</div> : <div className="empty-state"><div className="empty-state-icon"><CalendarDays size={18} /></div><div className="empty-state-title">Nenhuma sessão registrada nesta semana</div><p className="empty-state-copy">O tempo aparece enquanto você estuda com o registro ativo, sem precisar finalizar um simulado.</p></div>}
      </section>
    </main>
  );
}

function StatCard({ href, icon, label, value, foot }: { href: string; icon: React.ReactNode; label: string; value: string; foot: string }) {
  return <a className="stat-card" href={href}><div className="stat-label"><span>{label}</span><span style={{ color: "var(--red)" }}>{icon}</span></div><div className="stat-value">{value}</div><div className="stat-foot">{foot}</div></a>;
}

function Step({ href, icon, text, badge }: { href: string; icon: React.ReactNode; text: string; badge: string }) {
  return <a href={href} className="list-item"><span style={{ display: "flex", alignItems: "center", gap: 9, color: "var(--ink-soft)", fontSize: 12 }}>{icon}{text}</span><span className="badge">{badge}</span></a>;
}

function formatStudyDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit" }).format(new Date(`${value}T12:00:00-03:00`));
}

function BookStackIcon() {
  return <span style={{ fontSize: 17, fontWeight: 800 }}>§</span>;
}

function daysUntilExam(dateValue: string) {
  const target = new Date(dateValue).getTime();
  if (Number.isNaN(target)) return null;
  return Math.max(0, Math.ceil((target - Date.now()) / 86_400_000));
}

