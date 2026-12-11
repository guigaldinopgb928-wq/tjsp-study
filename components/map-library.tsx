"use client";
import { useState } from "react";
type MapDocument = { id: string; title: string; page_count: number; searchable_pages: number };
export function MapLibrary({ documents }: { documents: MapDocument[] }) {
  const [query, setQuery] = useState("");
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const filtered = documents.filter(document => normalize(document.title).includes(normalize(query)));
  return <section className="panel" style={{ marginTop: 24 }} aria-labelledby="map-library-title">
    <div className="panel-header"><div><h2 id="map-library-title" className="panel-title">Seus mapas e materiais em PDF</h2><p className="panel-kicker">{documents.length} arquivos originais para consultar e baixar. O conteúdo indexado também ajuda nas explicações e nos novos mapas.</p></div></div>
    <label className="form-field"><span className="form-label">Buscar PDF por matéria ou tema</span><input className="form-input" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Ex.: matemática, morfologia, direito penal" /></label>
    <p className="form-note" role="status">{filtered.length} arquivo(s) encontrado(s).</p>
    <div className="list-stack">{filtered.map(document => <article className="list-item" key={document.id} style={{ flexWrap: "wrap", gap: 12 }}>
      <div style={{ flex: "1 1 240px" }}><strong>{document.title}</strong><p className="panel-kicker">{document.page_count} página(s) · PDF original privado{document.searchable_pages < document.page_count ? ` · ${document.searchable_pages} com texto pesquisável` : ""}</p></div>
      <a className="action-button secondary" href={`/api/materials/${document.id}`} target="_blank" rel="noreferrer" aria-label={`Abrir PDF: ${document.title}`}>Abrir PDF</a>
      <a className="action-button secondary" href={`/api/materials/${document.id}?download=1`} download aria-label={`Baixar PDF: ${document.title}`}>Baixar PDF</a>
    </article>)}</div>
    {!filtered.length && <p className="status-note">Nenhum PDF corresponde à busca.</p>}
    <p className="form-note">Materiais de estudo fornecidos por você. A identificação da fonte não equivale à revisão de todas as regras ou à confirmação de vigência da legislação.</p>
  </section>;
}
