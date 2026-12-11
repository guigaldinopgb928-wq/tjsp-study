import { StudyActivityHistory } from "@/components/study-activity-history";
import { CheckCircle2 } from "lucide-react";
import { getDashboardSnapshot } from "@/lib/study-data";
import {formatStudyTime} from "@/lib/study-time";
import {StudySummaryRefresh} from "@/components/study-summary-refresh";

export default async function DesempenhoPage() {
  const snapshot = await getDashboardSnapshot();
  const lead = "Acertos, tentativas e tempo de estudo com denominadores explícitos.";
  return (
    <main className="content">
      <StudySummaryRefresh generatedAt={snapshot.generatedAt}/>
      <div className="eyebrow">Evoluir</div>
      <h1 className="page-title">Meu desempenho</h1>
      <p className="page-lead">{lead}</p>
      <StudyActivityHistory />
      {snapshot.status !== "ready" ? <p className="status-note">Não foi possível consultar as tentativas agora.</p> : !snapshot.questionsResolved && !snapshot.correctedAttempts ? <p className="status-note">Ainda não há respostas corrigidas. Confirme uma resposta para acompanhar seus acertos; o tempo de estudo já aparece no diário acima.</p> : <section className="status-card">
        <CheckCircle2 size={19} color="var(--positive)" aria-hidden="true" />
        <h2 style={{ marginTop: 12 }}>{snapshot.questionsResolved} resposta(s) corrigida(s)</h2>
        <p>{snapshot.correctAnswers} acertos em {snapshot.questionsResolved} respostas confirmadas, incluindo tentativas ainda em andamento e repetições. Taxa de acertos: {snapshot.accuracyPercent === null ? "indisponível" : `${snapshot.accuracyPercent}%`}.</p>
        <p>{snapshot.correctedAttempts} tentativa(s) finalizada(s), com {snapshot.correctedQuestions} questões ao todo e {snapshot.blankAnswers} em branco. Respostas em branco não entram na taxa acima.</p>
        <p>Tempo ativo registrado nesta semana: {formatStudyTime(snapshot.weeklySeconds)} em {snapshot.activeDays} dia(s), usando o mesmo diário de estudo.</p>
        <h3>Histórico recente</h3>
        <p>Últimas {snapshot.recentAttempts.length} de {snapshot.correctedAttempts} tentativa(s) corrigida(s). Abra uma tentativa para consultar o resultado.</p>
        <div className="list-stack">
          {snapshot.recentAttempts.map((attempt) => <a className="list-item" href={`/simulados/${attempt.id}/resultados`} key={attempt.id}>
            <span>{attempt.name}<small style={{ display: "block", color: "var(--ink-muted)" }}>{new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(attempt.submittedAt))} · {attempt.wrong} erros · {attempt.blank} em branco</small></span>
            <span className="badge">{attempt.correct}/{attempt.total} acertos</span>
          </a>)}
        </div>
      </section>}
    </main>
  );
}
