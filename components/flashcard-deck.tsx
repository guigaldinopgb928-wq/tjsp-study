"use client";

import { useEffect, useRef, useState } from "react";
import { FlashcardFiles, FlashcardGenerator } from "@/components/flashcard-tools";
import { publishStudyContext } from "@/lib/study-activity-client";
import { nextFlashcardReview, type FlashcardRating } from "@/lib/flashcard-schedule";

type Card = { origin: "catalog" | "personal"; sourceQuote: string | null; id: string; subject: string; topic: string; theme: string; coursePart: string | null; reviewStatus: string; externalId: string | null; front: string; back: string; sourceTitle: string; page: number; href: string; nextReviewAt: string | null; intervalDays: number; repetitions: number; due: boolean };
type Catalog = { themesSubject: string; cards: Card[]; summary: { total: number; due: number }; pagination: { page: number; pageSize: number; total: number; totalPages: number; hasNext: boolean }; subjects: { name: string; total: number }[]; themes: { name: string; total: number }[]; downloads: { id: string; title: string; kind: string; size: number }[] };
const ratings: { value: FlashcardRating; label: string }[] = [{ value: "again", label: "Não lembrei" }, { value: "hard", label: "Difícil" }, { value: "good", label: "Lembrei" }, { value: "easy", label: "Fácil" }];
const count = (value: number) => value.toLocaleString("pt-BR");
export function FlashcardDeck() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [subject, setSubject] = useState("");
  const [origin, setOrigin] = useState("");
  const [theme, setTheme] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [onlyDue, setOnlyDue] = useState(false);
  const [page, setPage] = useState(0);
  const [index, setIndex] = useState(0);
  const [reload, setReload] = useState(0);
  const [revealed, setRevealed] = useState("");
  const [reviewed, setReviewed] = useState<string[]>([]);
  const [format, setFormat] = useState("csv");
  useEffect(() => { const timer = setTimeout(() => { setSearch(searchDraft.trim()); setPage(0); }, 300); return () => clearTimeout(timer); }, [searchDraft]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(""); setRevealed("");
    const params = new URLSearchParams({ subject, theme, origin, q: search, due: onlyDue ? "1" : "0", page: String(page) });
    void (async () => {
      try {
        const response = await fetch(`/api/flashcards?${params}`, { cache: "no-store", signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error?.message || "Não foi possível carregar os flashcards.");
        if (controller.signal.aborted) return;
        if (page > 0 && page >= body.pagination.totalPages) { setPage(Math.max(0, body.pagination.totalPages - 1)); return; }
        setCatalog(body); setIndex(0);
      } catch (cause) { if (!controller.signal.aborted) { setCatalog(null); setError(cause instanceof Error ? cause.message : "Falha ao carregar os flashcards."); } }
      finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [subject, theme, origin, search, onlyDue, page, reload]);
  const cards = catalog?.cards ?? [];
  const card = cards[index];
  useEffect(() => { publishStudyContext({ subject: card?.subject ?? subject, topic: card?.theme ?? theme, label: "Revisão de flashcards" }); }, [card?.subject, card?.theme, subject, theme]);
  const selection = new URLSearchParams({ format, subject, theme, origin, q: search, due: onlyDue ? "1" : "0" });
  function nextCard() { setRevealed(""); if (index + 1 < cards.length) setIndex(index + 1); else if (catalog?.pagination.hasNext) setPage(page + 1); }
  async function review(rating: FlashcardRating) {
    if (!card || revealed !== card.id || saving.current || loading) return;
    saving.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/flashcards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: card.id, origin: card.origin, rating, repetitions: card.repetitions }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message || "Não foi possível salvar a revisão.");
      setCatalog(current => current ? { ...current, summary: { ...current.summary, due: Math.max(0, current.summary.due - Number(card.due)) }, cards: current.cards.map(item => item.id === card.id ? { ...item, ...body.review, due: false } : item) } : current);
      setReviewed(current => current.includes(card.id) ? current : [...current, card.id]); setRevealed("");
      setNotice(`Revisão salva. Próxima revisão deste cartão: ${new Date(body.review.nextReviewAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.`);
      if (onlyDue) setReload(value => value + 1); else nextCard();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao salvar a revisão."); }
    finally { saving.current = false; setBusy(false); }
  }
  return <section className="panel" aria-labelledby="flashcards-deck-title">
    <div className="panel-header"><div><h2 className="panel-title" id="flashcards-deck-title">Todos os seus flashcards</h2><p className="panel-kicker">{catalog ? `${count(catalog.summary.total)} cartões no acervo · ${count(catalog.summary.due)} para revisar · ${reviewed.length} revisados nesta sessão` : "Consultando seu acervo…"}</p></div><button className="action-button secondary" disabled={busy || loading} onClick={() => setReload(value => value + 1)}>Atualizar lista</button></div>
    <p className="form-note">Flashcards são cartões de pergunta e resposta para treinar a memória. Você pode consultar todos, revisar por tema ou baixar os materiais abaixo.</p>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center", margin: "24px 0" }}>
      <label className="form-field"><span className="form-label">Matéria</span><select className="form-input" disabled={busy} value={subject} onChange={event => { setSubject(event.target.value); setTheme(""); setPage(0); }}><option value="">Todas as matérias</option>{catalog?.subjects.map(item => <option key={item.name} value={item.name}>{item.name} ({count(item.total)})</option>)}</select></label>
      <label className="form-field"><span className="form-label">Tema</span><select className="form-input" value={theme} disabled={busy || loading || !subject} onChange={event => { setTheme(event.target.value); setPage(0); }}><option value="">{subject ? "Todos os temas desta matéria" : "Escolha uma matéria"}</option>{(catalog?.themesSubject === subject ? catalog.themes : []).map(item => <option key={item.name} value={item.name}>{item.name} ({count(item.total)})</option>)}</select></label>
      <label className="form-field"><span className="form-label">Origem dos cartões</span><select className="form-input" value={origin} disabled={busy} onChange={event => { setOrigin(event.target.value); setTheme(""); setPage(0); }}><option value="">Todos os cartões</option><option value="catalog">Acervo recebido e conferido</option><option value="personal">Meus cartões gerados por IA</option></select></label>
      <label className="form-field"><span className="form-label">Buscar assunto ou cartão</span><input type="search" className="text-input" value={searchDraft} disabled={busy} maxLength={160} onChange={event => setSearchDraft(event.target.value)} /></label>
      <label className="form-note"><input type="checkbox" checked={onlyDue} disabled={busy} onChange={event => { setOnlyDue(event.target.checked); setPage(0); }} /> Apenas cartões para revisar agora</label>
    </div>
    <FlashcardFiles files={catalog?.downloads ?? []} />
    <FlashcardGenerator subjects={catalog?.subjects ?? []} onCreated={(createdSubject, createdTheme) => { setSubject(createdSubject); setTheme(createdTheme); setOrigin("personal"); setSearchDraft(""); setSearch(""); setOnlyDue(false); setPage(0); setReload(value => value + 1); }} />
    <section aria-labelledby="flashcards-download-title" className="status-note" style={{ marginBottom: 24 }}>
      <h3 id="flashcards-download-title" className="panel-title">Exportar cartões para estudar em outros aplicativos</h3>
      <p className="form-note">O download do acervo inclui todos os cartões, além dos 50 mostrados em cada página. “Seleção” usa a matéria, o tema, a busca e o filtro de revisão atuais.</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "end" }}>
        <label className="form-field"><span className="form-label">Formato do download</span><select className="form-input" value={format} onChange={event => setFormat(event.target.value)}><option value="csv">CSV — planilha</option><option value="anki">TSV — importar no Anki</option><option value="json">JSON — dados completos</option></select></label>
        <a download className="action-button" href={`/api/flashcards/export?format=${format}`}>Baixar todo o acervo{catalog ? ` (${count(catalog.summary.total)})` : ""}</a>
        {catalog && !loading && searchDraft.trim() === search && catalog.pagination.total > 0 && <a download className="action-button secondary" href={`/api/flashcards/export?${selection}`}>Baixar seleção ({count(catalog.pagination.total)})</a>}
      </div>

    </section>
    {loading ? <p role="status">Carregando esta página de flashcards…</p> : card ? <article aria-labelledby="flashcard-question">
      <p className="eyebrow">{card.subject} · {card.theme} · cartão {count(page * (catalog?.pagination.pageSize ?? 50) + index + 1)} de {count(catalog?.pagination.total ?? 0)} nesta seleção</p>
      <p className="form-note">{card.coursePart && `${card.coursePart} · `}{card.topic}{card.externalId && ` · ${card.externalId}`} · {card.reviewStatus === "gerado_ia" ? "Pessoal, gerado por IA; confira a fonte" : card.reviewStatus === "recebido" ? "Material recebido, ainda não revisado" : "Cartão conferido com a fonte"}</p>
      <h3 id="flashcard-question" className="panel-title" style={{ margin: "16px 0", lineHeight: 1.5 }}>{card.front}</h3>
      {revealed !== card.id ? <button className="action-button" onClick={() => setRevealed(card.id)}>Mostrar resposta</button> : <div>
        <p style={{ whiteSpace: "pre-wrap", lineHeight: 1.8 }}>{card.back}</p>
        {card.sourceQuote && <blockquote className="form-note" style={{ whiteSpace: "pre-wrap" }}>Trecho usado: “{card.sourceQuote}”</blockquote>}
        <p className="form-note"><a href={card.href} target="_blank" rel="noreferrer">Conferir fonte · página {card.page} do PDF</a><br />{card.sourceTitle}</p>
        <p className="form-label" style={{ marginTop: 24 }}>Como foi lembrar?</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>{ratings.map(rating => {
          const days = nextFlashcardReview(rating.value, card.intervalDays, card.repetitions).intervalDays;
          return <button className="action-button secondary" key={rating.value} disabled={busy} onClick={() => void review(rating.value)}>{rating.label} · {days ? `${days} dia${days === 1 ? "" : "s"}` : "10 min"}</button>;
        })}</div>
      </div>}
      {card.nextReviewAt && <p className="form-note">Agendado para {new Date(card.nextReviewAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} · {card.repetitions} revisão(ões)</p>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 24 }}><button className="action-button secondary" disabled={busy || index === 0} onClick={() => { setIndex(index - 1); setRevealed(""); }}>Cartão anterior</button><button className="action-button secondary" disabled={busy || (index + 1 === cards.length && !catalog?.pagination.hasNext)} onClick={nextCard}>Próximo cartão</button></div>
      <p className="form-note">Navegar pelos cartões não altera seu histórico. A revisão só é salva quando você avalia como foi lembrar.</p>
      <details style={{ marginTop: 20 }}><summary>Explorar os {cards.length} cartões desta página</summary><ol start={page * (catalog?.pagination.pageSize ?? 50) + 1}>{cards.map((item, position) => <li key={item.id} style={{ margin: "12px 0" }}><button className="action-button secondary" disabled={busy} aria-current={position === index ? "true" : undefined} onClick={() => { setIndex(position); setRevealed(""); }}>{item.externalId ? `${item.externalId} · ` : ""}{item.front}</button></li>)}</ol></details>
    </article> : <p className="status-note">Nenhum cartão corresponde a esta seleção. Experimente outra busca ou desmarque “Apenas cartões para revisar agora”.</p>}
    {catalog && <nav aria-label="Páginas de flashcards" style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", marginTop: 24 }}><button className="action-button secondary" disabled={loading || busy || page === 0} onClick={() => setPage(page - 1)}>Página anterior</button><span className="form-note">Página {catalog.pagination.totalPages ? page + 1 : 0} de {catalog.pagination.totalPages} · {count(catalog.pagination.total)} cartões encontrados</span><button className="action-button secondary" disabled={loading || busy || !catalog.pagination.hasNext} onClick={() => setPage(page + 1)}>Próxima página</button></nav>}
    {busy && <p role="status" className="form-note">Salvando revisão…</p>}
    {notice && <p role="status" className="form-note">{notice}</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
    <p style={{ marginTop: 24 }}><a className="action-button secondary" href="/jogos">Praticar nos jogos de memorização</a></p>
    <p className="form-note" style={{ marginTop: 24 }}>Os cartões recebidos mantêm o conteúdo original e a indicação de revisão pendente. Conferir uma fonte não equivale a uma revisão pedagógica integral.</p>
  </section>;
}
