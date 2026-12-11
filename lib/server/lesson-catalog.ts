import type { Pool, RowDataPacket } from "mysql2/promise";
import { safeLessonCollectionUrl, safeLessonUrl, type Lesson } from "@/lib/lesson-catalog";

export async function loadLessonCatalog(db: Pool): Promise<Lesson[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT r.id, r.title, r.professor, r.url, r.verification_status,
    r.discipline_id, r.duration_seconds, r.resource_kind, r.review_note, DATE_FORMAT(r.reviewed_at, '%Y-%m-%d') AS reviewed_at, d.name AS discipline FROM teacher_resources r
    LEFT JOIN disciplines d ON d.id = r.discipline_id
    WHERE r.free_access = 1 OR r.verification_status <> 'verificado_link'
    ORDER BY r.recommended_order, d.name, r.title, r.id`);
  return rows.map(row => {
    const statuses: Record<string, NonNullable<Lesson["reviewStatus"]>> = { verificado_link: "video", verificado_canal: "channel", verificado_playlist: "playlist", verificado_material: "intro", indisponivel: "private", restrito: "members", incompleto: "incomplete" };
    let reviewStatus = statuses[String(row.verification_status)] ?? "pending";
    const publicResource = ["video", "channel", "playlist", "intro"].includes(reviewStatus);
    const safeUrl = reviewStatus === "channel" || reviewStatus === "playlist" ? safeLessonCollectionUrl(row.url, reviewStatus) : safeLessonUrl(row.url);
    const url = publicResource ? safeUrl : null;
    if (publicResource && !safeUrl) reviewStatus = "incomplete";
    const verified = reviewStatus === "video" && Boolean(url);
    return { id: String(row.id), title: String(row.title), professor: String(row.professor),
      disciplineId: row.discipline_id ? String(row.discipline_id) : null,
      discipline: row.discipline ? String(row.discipline) : "Geral / estratégias de estudo",
      url, verified, reviewStatus,
      reviewNote: publicResource && !safeUrl ? "O endereço deste registro é inválido. A abertura foi desativada para nova conferência." : row.review_note ? String(row.review_note) : null,
      reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
      durationSeconds: (verified || reviewStatus === "intro") && Number.isSafeInteger(Number(row.duration_seconds)) && Number(row.duration_seconds) > 0 ? Number(row.duration_seconds) : null };
  });
}
