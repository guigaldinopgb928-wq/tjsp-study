export type Lesson = {
  id: string;
  title: string;
  professor: string;
  disciplineId: string | null;
  discipline: string;
  url: string | null;
  verified: boolean;
  durationSeconds?: number | null;
  reviewStatus?: "video" | "channel" | "playlist" | "intro" | "private" | "members" | "incomplete" | "pending";
  reviewNote?: string | null;
  reviewedAt?: string | null;
};

export function formatLessonDuration(seconds: number | null | undefined): string | null {
  if (!Number.isSafeInteger(seconds) || !seconds || seconds < 0) return null;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return [hours, String(minutes).padStart(2, "0"), String(remainder).padStart(2, "0")].join(":");
}

export function safeLessonUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    if (!["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(host)) return null;
    const path = url.pathname.split("/").filter(Boolean);
    const id = host === "youtu.be" ? (path.length === 1 ? path[0] : null)
      : url.pathname === "/watch" ? url.searchParams.get("v")
      : ["live", "shorts"].includes(path[0]) && path.length === 2 ? path[1] : null;
    if (!id || !/^[a-zA-Z0-9_-]{11}$/.test(id)) return null;
    // Canonical video links cannot forward viewers through arbitrary query parameters.
    return `https://www.youtube.com/watch?v=${id}`;
  } catch { return null; }
}

export function safeLessonCollectionUrl(value: unknown, kind: "channel" | "playlist"): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port || !["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname.toLowerCase())) return null;
    if (kind === "channel" && /^\/@[a-zA-Z0-9_.-]{3,100}\/?$/.test(url.pathname)) return `https://www.youtube.com${url.pathname.replace(/\/$/, "")}`;
    const list = url.searchParams.get("list");
    if (kind === "playlist" && url.pathname === "/playlist" && list && /^PL[a-zA-Z0-9_-]{16,64}$/.test(list)) return `https://www.youtube.com/playlist?list=${list}`;
    return null;
  } catch { return null; }
}

export function filterLessons(lessons: Lesson[], query: string, disciplineId: string, duration = "all"): Lesson[] {
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  return lessons.filter(lesson => (!disciplineId || (lesson.disciplineId ?? "geral") === disciplineId)
    && (duration !== "one-to-two-hours" || (lesson.durationSeconds != null && lesson.durationSeconds >= 3600 && lesson.durationSeconds <= 7200))
    && terms.every(term => normalize(`${lesson.title} ${lesson.professor} ${lesson.discipline}`).includes(term)));
}
