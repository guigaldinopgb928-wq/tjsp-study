import { PendingModuleState } from "@/components/private-state";

export function ModulePage({ eyebrow, title, lead, statusTitle, statusDescription }: { eyebrow: string; title: string; lead: string; statusTitle: string; statusDescription: string }) {
  return (
    <main className="content">
      <div className="eyebrow">{eyebrow}</div>
      <h1 className="page-title">{title}</h1>
      <p className="page-lead">{lead}</p>
      <PendingModuleState title={statusTitle} description={statusDescription} />
    </main>
  );
}
