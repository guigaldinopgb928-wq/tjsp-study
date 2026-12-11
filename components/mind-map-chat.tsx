"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, LoaderCircle, Send } from "lucide-react";
import { publishStudyContext } from "@/lib/study-activity-client";
import type { MindMap, MindMapNode, MindMapSummary } from "@/lib/mind-map-types";

function MapTree({ map }: { map: MindMap }) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const nodes = new Map(map.nodes.map((node) => [node.id, node]));
  const childIds = new Set(map.edges.map((edge) => edge.target));
  const roots = map.nodes.filter((node) => node.kind === "central" || !childIds.has(node.id));
  // Older saved maps may contain graph cycles. Render every node once, safely.
  const visited = new Set<string>();
  function branch(node: MindMapNode, depth: number, relation?: string): React.ReactNode {
    if (visited.has(node.id)) return null;
    visited.add(node.id);
    const edges = map.edges.filter((edge) => edge.source === node.id && nodes.has(edge.target) && !visited.has(edge.target));
    const children = edges.map((edge) => branch(nodes.get(edge.target)!, depth + 1, edge.label)).filter(Boolean);
    return <li key={node.id} style={{ listStyle: "none", minWidth: 0 }}>
      {relation && <p className="panel-kicker" style={{ margin: "10px 0 6px" }}>↓ {relation}</p>}
      <article className="map-node" style={{ overflowWrap: "anywhere", ...(depth === 0 ? { borderLeftWidth: 5 } : {}) }}>
        {children.length ? <button type="button" onClick={() => setCollapsed((current) => { const next = new Set(current); if (next.has(node.id)) next.delete(node.id); else next.add(node.id); return next; })} aria-expanded={!collapsed.has(node.id)} style={{ display: "flex", alignItems: "center", gap: 6, width: "100%", textAlign: "left", padding: 0, border: 0, background: "transparent", color: "inherit", font: "inherit", cursor: "pointer" }}>{collapsed.has(node.id) ? <ChevronRight size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}<strong>{node.label}</strong></button> : <strong>{node.label}</strong>}
        {node.kind === "example" && <small style={{ display: "block", marginTop: 5 }}>Exemplo para compreender</small>}
        {node.kind === "attention" && <small style={{ display: "block", marginTop: 5 }}>Ponto de atenção</small>}
        {node.detail && <p>{node.detail}</p>}
        <small>{node.source_ids?.map((id) => { const source = map.citations.find((citation) => citation.id === id); return source ? <a key={id} href={source.href} target="_blank" rel="noreferrer" title={`${source.title}, página ${source.page}`} style={{ marginRight: 8 }}>[{id}] p. {source.page}</a> : id === "U1" ? <a key={id} href="#map-user-note">[U1] Sua anotação</a> : null; }) ?? node.source_note ?? "Fonte não registrada neste mapa antigo."}</small>
      </article>
      {children.length > 0 && <ul hidden={collapsed.has(node.id)} style={{ ...(collapsed.has(node.id) ? {} : { display: "grid" }), gap: 10, margin: "0 0 0 12px", padding: "0 0 0 12px", borderLeft: "1px solid var(--line)", ...(depth === 0 ? { gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", marginLeft: 0 } : {}) }}>{children}</ul>}
    </li>;
  }
  const tree = roots.map((node) => branch(node, 0));
  const remaining = map.nodes.filter((node) => !visited.has(node.id)).map((node) => branch(node, 0));
  return <><div style={{ display: "flex", gap: 8, marginBottom: 14 }}><button className="action-button secondary" type="button" onClick={() => setCollapsed(new Set())}>Expandir ramos</button><button className="action-button secondary" type="button" onClick={() => setCollapsed(new Set(map.nodes.filter((node) => !roots.includes(node)).map((node) => node.id)))}>Recolher detalhes</button></div><ul aria-label="Conceitos e relações do mapa" style={{ display: "grid", gap: 16, padding: 0, margin: 0 }}>{tree}{remaining}</ul></>;
}

export function MindMapChat() {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [map, setMap] = useState<MindMap | null>(null);
  useEffect(()=>{publishStudyContext({subject:"",topic:map?.title??"",label:"Mapa mental"});},[map?.title]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<MindMapSummary[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/mind-maps", { credentials: "include", cache: "no-store", signal: controller.signal }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message ?? "Não foi possível carregar seus mapas.");
      setSaved((current) => [...current, ...data.maps.filter((item: MindMapSummary) => !current.some((existing) => existing.id === item.id))]);
    }).catch((reason) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Mapas indisponíveis."); });
    return () => controller.abort();
  }, []);
  async function openMap(id: string) {
    setBusy(true); setError(null);
    try {
      const response = await fetch(`/api/mind-maps?id=${encodeURIComponent(id)}`, { credentials: "include", cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message ?? "Não foi possível abrir o mapa.");
      setMap(data.map); setTitle(data.map.title); setContent(data.map.content ?? "");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Mapa indisponível."); }
    finally { setBusy(false); }
  }
  async function generate(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(null);
    try {
      const response = await fetch("/api/mind-maps", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ title, content }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message ?? "Não foi possível gerar o mapa.");
      setMap(data.map);
      setSaved((current) => [{ id: data.map.id, title: data.map.title, verified: false, created_at: new Date().toISOString() }, ...current]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível gerar o mapa."); }
    finally { setBusy(false); }
  }
  return <div className="map-layout">
    <section className="panel"><div className="panel-header"><div><h2 className="panel-title">Organize o assunto</h2><p className="panel-kicker">Escolha um tema do acervo ou acrescente suas anotações. O mapa conecta ideias, condições e exemplos com suas fontes.</p></div></div>
      <form onSubmit={generate} aria-busy={busy}>
        <label className="field-label" htmlFor="map-title">Assunto do mapa</label><input id="map-title" className="text-input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ex.: Poderes administrativos" minLength={2} maxLength={255} required disabled={busy} />
        <label className="field-label" htmlFor="map-content">Trecho ou anotação (opcional)</label><textarea id="map-content" className="text-area" rows={9} value={content} onChange={(event) => setContent(event.target.value)} placeholder="Você pode colar um trecho para focar o mapa. Sem anotação, o tutor busca o assunto nas apostilas e provas indexadas." minLength={10} maxLength={24000} disabled={busy} />
        <button className="action-button" type="submit" disabled={busy}>{busy ? <><LoaderCircle size={15} className="spin" /> Organizando…</> : <><Send size={15} /> {map ? "Gerar nova versão" : "Gerar mapa"}</>}</button>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="list-stack"><button className="action-button secondary" type="button" disabled={busy} onClick={() => { setMap(null); setTitle(""); setContent(""); setError(null); }}>Novo assunto</button><p className="panel-kicker">Mapas salvos · {saved.length}{saved.length >= 50 ? " mais recentes" : ""}</p>{saved.map((item) => <button className="fixture-option" type="button" key={item.id} disabled={busy} aria-pressed={map?.id === item.id} onClick={() => openMap(item.id)}>{item.title}</button>)}</div>
    </section>
    {map ? <section className="panel" aria-label="Mapa gerado"><div className="panel-header"><div><h2 className="panel-title">{map.title}</h2><p className="panel-kicker">Rascunho de estudo · clique nos ramos para expandir e nas referências para conferir as páginas.</p></div></div>
      <MapTree key={map.id} map={map} />
      {map.caveat && <p className="status-note">Observação: {map.caveat}</p>}
      <div className="list-stack"><h3 className="panel-title">Fontes deste mapa</h3>{map.citations.map((source) => <details key={source.id}><summary>[{source.id}] {source.title} · página {source.page}</summary><p style={{ whiteSpace: "pre-wrap", fontSize: 13, lineHeight: 1.6 }}>{source.excerpt}</p><a href={source.href} target="_blank" rel="noreferrer">Abrir página no documento</a></details>)}{map.content && <details id="map-user-note"><summary>[U1] Sua anotação · não verificada</summary><p style={{ whiteSpace: "pre-wrap" }}>{map.content}</p></details>}{!map.citations.length && !map.content && <p className="panel-kicker">Este mapa antigo não possui trechos de origem armazenados.</p>}</div>
    </section> : <section className="status-card"><h2>Veja as ideias se conectarem</h2><p>Escolha um assunto para gerar um mapa ou reabra um dos seus mapas salvos.</p></section>}
  </div>;
}
