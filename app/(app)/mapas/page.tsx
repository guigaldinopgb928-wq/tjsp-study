import { MindMapChat } from "@/components/mind-map-chat";
import { MapLibrary } from "@/components/map-library";
import { getAuthorizedAdmin } from "@/lib/server/study-api";
import type { RowDataPacket } from "mysql2";

export const dynamic = "force-dynamic";

export default async function MapasPage() {
  const access = await getAuthorizedAdmin();
  let documents: { id: string; title: string; page_count: number; searchable_pages: number }[] = [];
  let unavailable = false;
  if (!access.response) {
    try {
      const [rows] = await access.db.query<RowDataPacket[]>(`SELECT d.id,d.title,a.page_count,(SELECT COUNT(*) FROM source_pages p WHERE p.document_id=d.id AND p.extraction_status='extraido') AS searchable_pages FROM source_documents d JOIN source_assets a ON a.document_id=d.id WHERE d.source_type='mapa_mental' ORDER BY d.title`);
      documents = rows.map(row => ({ id: row.id, title: row.title, page_count: Number(row.page_count), searchable_pages: Number(row.searchable_pages) }));
    } catch { unavailable = true; }
  }
  return <main className="content"><div className="eyebrow">Aprender · mapas mentais</div><h1 className="page-title">Converse com o conteúdo.</h1><p className="page-lead">Gere um mapa para uma dúvida específica ou consulte os PDFs por matéria. As apostilas e os mapas do acervo ajudam a conectar conceitos, regras e exemplos com suas fontes.</p><MindMapChat />{unavailable ? <p className="form-error" role="alert">Não foi possível carregar os PDFs. Tente novamente.</p> : <MapLibrary documents={documents} />}</main>;
}
