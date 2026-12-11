import type { Pool, RowDataPacket } from "mysql2/promise";
import downloads from "@/data/curation/flashcard-downloads.json";

export type FlashcardFilters = { subject: string; theme: string; search: string; onlyDue: boolean; origin?: string };
export function flashcardFilters(params: URLSearchParams): FlashcardFilters {
  const subject = (params.get("subject") ?? "").trim().slice(0, 100);
  return { subject, theme: subject ? (params.get("theme") ?? "").trim().slice(0, 120) : "", search: (params.get("q") ?? "").trim().slice(0, 160), onlyDue: params.get("due") === "1", origin: ["catalog", "personal"].includes(params.get("origin") ?? "") ? params.get("origin")! : "" };
}
const joins = `FROM (
 SELECT c.id,c.subject,c.topic,c.theme,c.course_part,c.review_status,c.external_id,c.front_md,c.back_md,c.display_order,p.document_id,p.page_number,d.title,
 f.next_review_at,COALESCE(f.interval_days,0) AS interval_days,COALESCE(f.repetitions,0) AS repetitions,(f.id IS NULL OR f.next_review_at<=UTC_TIMESTAMP(3)) AS due,'catalog' AS origin,NULL AS source_quote
 FROM flashcard_catalog c JOIN source_pages p ON p.id=c.source_page_id JOIN source_documents d ON d.id=p.document_id LEFT JOIN flashcards f ON f.catalog_id=c.id AND f.user_id=? WHERE c.active=1
 UNION ALL
 SELECT c.id,c.subject,c.theme AS topic,c.theme,NULL AS course_part,'gerado_ia' AS review_status,NULL AS external_id,c.front_md,c.back_md,-1 AS display_order,p.document_id,p.page_number,d.title,
 c.next_review_at,c.interval_days,c.repetitions,(c.next_review_at IS NULL OR c.next_review_at<=UTC_TIMESTAMP(3)) AS due,'personal' AS origin,c.source_quote
 FROM personal_flashcards c JOIN source_pages p ON p.id=c.source_page_id JOIN source_documents d ON d.id=p.document_id WHERE c.user_id=?
) c`;
export function flashcardSelection(userId: string, filters: FlashcardFilters) {
  const conditions = ["1=1"], values: unknown[] = [userId, userId];
  if (filters.subject) { conditions.push("c.subject=?"); values.push(filters.subject); }
  if (filters.subject && filters.theme) { conditions.push("c.theme=?"); values.push(filters.theme); }
  if (filters.origin) { conditions.push("c.origin=?"); values.push(filters.origin); }
  if (filters.search) {
    conditions.push("CONCAT_WS(' ',c.front_md,c.topic,c.theme,c.external_id) LIKE ? ESCAPE '='");
    values.push(`%${filters.search.replace(/[=%_]/g, value => `=${value}`)}%`);
  }
  if (filters.onlyDue) conditions.push("c.due=1");
  return { sql: `${joins} WHERE ${conditions.join(" AND ")}`, values };
}
export function publicFlashcard(row: RowDataPacket) {
  return { id: String(row.id), subject: String(row.subject), topic: String(row.topic), theme: String(row.theme), coursePart: row.course_part as string | null, reviewStatus: String(row.review_status), origin: String(row.origin), sourceQuote: row.source_quote as string | null, externalId: row.external_id as string | null, front: String(row.front_md), back: String(row.back_md), sourceTitle: String(row.title), page: Number(row.page_number), href: `/api/materials/${row.document_id}#page=${row.page_number}`, nextReviewAt: row.next_review_at as string | null, intervalDays: Number(row.interval_days), repetitions: Number(row.repetitions), due: Boolean(row.due) };
}
export async function loadFlashcardPage(db: Pool, userId: string, filters: FlashcardFilters, page: number, pageSize = 50) {
  const selected = flashcardSelection(userId, filters);
  const [[cards], [matched], [summary], [subjects], [themes]] = await Promise.all([
    db.query<RowDataPacket[]>(`SELECT c.* ${selected.sql} ORDER BY c.display_order,c.id LIMIT ? OFFSET ?`, [...selected.values, pageSize, page * pageSize]),
    db.query<RowDataPacket[]>(`SELECT COUNT(*) AS total ${selected.sql}`, selected.values),
    db.query<RowDataPacket[]>(`SELECT COUNT(*) AS total,COALESCE(SUM(c.due),0) AS due ${joins}`, [userId, userId]),
    db.query<RowDataPacket[]>(`SELECT subject AS name,COUNT(*) AS total ${joins} GROUP BY subject ORDER BY subject`, [userId, userId]),
    filters.subject ? db.query<RowDataPacket[]>(`SELECT theme AS name,COUNT(*) AS total ${joins} WHERE subject=? ${filters.origin ? "AND origin=?" : ""} GROUP BY theme ORDER BY theme`, [userId, userId, filters.subject, ...(filters.origin ? [filters.origin] : [])]) : Promise.resolve([[]]),
  ]);
  const total = Number(matched[0].total);
  return { cards: cards.map(publicFlashcard), summary: { total: Number(summary[0].total), due: Number(summary[0].due) }, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize), hasNext: (page + 1) * pageSize < total }, subjects: subjects.map(row => ({ name: String(row.name), total: Number(row.total) })), themes: themes.map(row => ({ name: String(row.name), total: Number(row.total) })), themesSubject: filters.subject, downloads: downloads.map(({ id, title, kind, size }) => ({ id, title, kind, size })) };
}
export async function loadFlashcardExport(db: Pool, userId: string, filters: FlashcardFilters) {
  const selected = flashcardSelection(userId, filters);
  const [rows] = await db.query<RowDataPacket[]>(`SELECT c.* ${selected.sql} ORDER BY c.subject,c.theme,c.display_order,c.id`, selected.values);
  return rows.map(publicFlashcard);
}
