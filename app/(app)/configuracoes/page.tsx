import { ProfileSettings } from "@/components/profile-settings";
import { AiBudgetStatus } from "@/components/ai-budget-status";

export default function SettingsPage() {
  return <main className="content"><div className="eyebrow">Organizar · configurações</div><h1 className="page-title">Seu perfil.</h1><p className="page-lead">Atualize seu nome e sua foto de perfil.</p><ProfileSettings /><AiBudgetStatus /></main>;
}
