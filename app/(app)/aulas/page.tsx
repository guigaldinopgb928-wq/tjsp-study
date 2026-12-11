import { LessonCatalog } from "@/components/lesson-catalog";
import { getAuthorizedAdmin } from "@/lib/server/study-api";
import { loadLessonCatalog } from "@/lib/server/lesson-catalog";
import type { Lesson } from "@/lib/lesson-catalog";

export default async function AulasPage({ searchParams }: { searchParams: Promise<{ busca?: string }> }) {
  const access = await getAuthorizedAdmin();
  const params = await searchParams;
  let lessons: Lesson[] = [];
  let unavailable = Boolean(access.response);
  if (!access.response) {
    try { lessons = await loadLessonCatalog(access.db); } catch { unavailable = true; }
  }
  return <main className="content"><div className="eyebrow">Aprender</div><h1 className="page-title">Aulas gratuitas</h1><p className="page-lead">Encontre aulas por matéria e abra o vídeo no canal original. Consulte também as playlists, os canais e o resultado da conferência dos registros recebidos.</p>
    {unavailable ? <section className="status-card" role="alert"><h2>Catálogo indisponível</h2><p>Não foi possível carregar as aulas. Atualize a página para tentar novamente.</p></section> : <LessonCatalog lessons={lessons} initialQuery={typeof params.busca === "string" ? params.busca.slice(0, 160) : ""} />}
  </main>;
}
