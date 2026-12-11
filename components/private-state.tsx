import { AlertTriangle, Database, ShieldAlert } from "lucide-react";

export function ConfigurationState() {
  return (
    <section className="status-card" role="status">
      <Database size={19} color="var(--warning)" aria-hidden="true" />
      <h2 style={{ marginTop: 12 }}>Ambiente privado ainda não configurado</h2>
      <p>
        O layout está disponível, mas o acesso real depende do banco interno e da identidade privada do único usuário. Nenhum dado de estudo fictício é exibido enquanto o banco não estiver conectado.
      </p>
      <p>Configure <code>DATABASE_URL</code> e uma das variáveis de identidade privada no ambiente server-only do projeto.</p>
    </section>
  );
}

export function ForbiddenState() {
  return (
    <section className="status-card" role="alert" style={{ borderLeftColor: "var(--danger)" }}>
      <ShieldAlert size={19} color="var(--danger)" aria-hidden="true" />
      <h2 style={{ marginTop: 12 }}>Usuário não autorizado</h2>
      <p>Este ambiente aceita somente o usuário privado configurado pelo responsável. Nenhuma conta pública pode criar acesso.</p>
    </section>
  );
}

export function PendingModuleState({ title, description }: { title: string; description: string }) {
  return (
    <section className="status-card" role="status">
      <AlertTriangle size={19} color="var(--warning)" aria-hidden="true" />
      <h2 style={{ marginTop: 12 }}>{title}</h2>
      <p>{description}</p>
    </section>
  );
}
