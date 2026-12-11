import type { RowDataPacket } from "mysql2";
import { getAuthorizedAdmin } from "@/lib/server/study-api";
type Material = RowDataPacket & { id: string; title: string; source_type: string; source_year: number | null; page_count: number };
export default async function LibraryPage() {
  const access = await getAuthorizedAdmin();
  let materials: Material[] = [];
  let unavailable = false;
  if (!access.response) {
    try { const [rows] = await access.db.query<Material[]>("SELECT d.id, d.title, d.source_type, d.source_year, a.page_count FROM source_documents d INNER JOIN source_assets a ON a.document_id = d.id ORDER BY d.source_year, d.title"); materials = rows; } catch { unavailable = true; }
  }
  const groups = [{ title: "Apostilas", items: materials.filter(m => m.source_type.includes("apostila")) }, { title: "Mapas mentais e materiais de apoio", items: materials.filter(m => m.source_type === "mapa_mental") }, { title: "Editais", items: materials.filter(m => m.source_type === "edital") }, { title: "Provas e gabaritos", items: materials.filter(m => !m.source_type.includes("apostila") && m.source_type !== "mapa_mental" && m.source_type !== "edital") }];
  return <main className="content"><div className="eyebrow">Aprender · biblioteca</div><h1 className="page-title">Materiais com fonte e vigência.</h1><p className="page-lead">Consulte os PDFs originais recebidos. Os arquivos completos ficam em armazenamento privado e exigem sua sessão.</p>{unavailable && <p className="form-error" role="alert">A biblioteca está indisponível. Tente novamente em alguns instantes.</p>}{groups.map((group, index) => <section className="panel" style={index ? { marginTop: 18 } : undefined} key={group.title}><div className="panel-header"><div><h2 className="panel-title">{group.title}</h2><p className="panel-kicker">Fonte original integral, com verificação de integridade.</p></div></div><div className="list-stack">{group.items.map(material => <div className="list-item" key={material.id}><span><strong>{material.title}</strong><small style={{ display: "block", color: "var(--muted)", marginTop: 4 }}>{material.page_count} páginas · acesso privado</small></span><a className="action-button secondary" href={`/api/materials/${material.id}`} target="_blank" rel="noreferrer">Abrir PDF</a></div>)}</div>{!group.items.length && <p className="status-note">Nenhum material desta categoria foi importado.</p>}</section>)}</main>;
}
