import { TechnicalFixtureExam } from "@/components/technical-fixture-exam";

export default function TechnicalTestPage() {
  const enabled = process.env.NODE_ENV !== "production" || process.env.ENABLE_TEST_FIXTURES === "true";
  return <main className="content"><div className="eyebrow">Ferramentas · fallback de integração</div><h1 className="page-title">Teste técnico do fluxo</h1><p className="page-lead">Use somente para validar botões, cronômetro, navegação, persistência local e correção isolada enquanto a prova real ainda não está acessível.</p><TechnicalFixtureExam enabled={enabled} /></main>;
}
