import { MemoryReview } from "@/components/memory-review";
import { ErrorNotebook } from "@/components/error-notebook";

export const dynamic = "force-dynamic";

export default function ErrorNotebookPage() {
  return <main className="content"><div className="eyebrow">Analisar · caderno de erros</div><h1 className="page-title">Erros que viram próximos passos.</h1><p className="page-lead">Tudo que for errado em uma tentativa corrigida fica salvo aqui para refazer, com a resposta oficial protegida até a correção.</p><ErrorNotebook /><MemoryReview /></main>;
}
