export const STUDY_CONTEXT_EVENT = "tjsp:study-context";
export type StudyContext = { subject: string; topic: string; label?: string };
let latestContext: (StudyContext & { route: string }) | null = null;
export function publishStudyContext(context: StudyContext) {
  if (typeof window === "undefined") return;
  latestContext = { subject: context.subject.slice(0,120), topic: context.topic.slice(0,180), label: context.label?.slice(0,180), route: window.location.pathname };
  window.dispatchEvent(new CustomEvent(STUDY_CONTEXT_EVENT, { detail: latestContext }));
}
export function currentStudyContext(route: string): StudyContext | null {
  return latestContext?.route === route ? latestContext : null;
}
export function studyActivityName(route: string): string | null {
  const first = route.split("/")[1];
  const names: Record<string,string> = { biblioteca: "Biblioteca", aulas: "Aulas", mapas: "Mapas mentais", flashcards: "Flashcards", jogos: "Jogos de memória", "banco-de-questoes": "Banco de questões", simulados: "Simulados e provas", redacao: "Redação", tutor: "Tutor IA", "caderno-de-erros": "Revisão de erros", radar: "Radar Vunesp" };
  if (!/^\/[a-z-]+(?:\/[a-f\d-]{36}(?:\/resultados)?)?$/.test(route)) return null;
  return names[first] ?? null;
}
