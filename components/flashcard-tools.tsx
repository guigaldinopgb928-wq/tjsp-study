"use client";

import { useRef, useState } from "react";

type Download = { id: string; title: string; kind: string; size: number };
export function FlashcardFiles({ files }: { files: Download[] }) {
  const [selectedId, setSelectedId] = useState("");
  const [openedId, setOpenedId] = useState("");
  const pdfs = files.filter(file => file.kind === "pdf");
  const selected = pdfs.find(file => file.id === selectedId);
  const opened = pdfs.find(file => file.id === openedId);
  return <section className="status-note" aria-labelledby="flashcard-files-title" style={{ marginBottom: 24 }}>
    <h3 id="flashcard-files-title" className="panel-title">PDFs de flashcards por matéria</h3>
    <p className="form-note">Escolha um arquivo para ler aqui ou baixar separadamente. O pacote completo continua disponível.</p>
    <label className="form-field"><span className="form-label">Escolher PDF</span><select className="form-input" value={selectedId} onChange={event => { setSelectedId(event.target.value); setOpenedId(""); }}><option value="">Selecione um PDF</option>{pdfs.map(file => <option key={file.id} value={file.id}>{file.title}</option>)}</select></label>
    {selected && <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 16 }}><button className="action-button" onClick={() => setOpenedId(selected.id)}>Abrir PDF no aplicativo</button><a download className="action-button secondary" href={`/api/flashcards/files/${selected.id}?download=1`}>Baixar este PDF</a><span className="form-note">{(selected.size / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} MB</span></div>}
    {opened && <div style={{ marginTop: 16 }}><div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}><strong>{opened.title}</strong><button className="action-button secondary" onClick={() => setOpenedId("")}>Fechar visualização</button><a href={`/api/flashcards/files/${opened.id}`} target="_blank" rel="noreferrer">Abrir em outra aba</a></div><iframe key={opened.id} title={`Visualização: ${opened.title}`} src={`/api/flashcards/files/${opened.id}`} style={{ width: "100%", height: "70vh", minHeight: 350, border: 0, marginTop: 16 }} /><p className="form-note">Se o leitor do navegador não aparecer, use “Abrir em outra aba” ou baixe este PDF.</p></div>}
    <p style={{ marginTop: 16 }}><a download className="action-button secondary" href="/api/flashcards/files/pacote-original?download=1">Baixar todos os PDFs e arquivos originais (ZIP)</a></p>
    <p className="form-note">Os arquivos originais preservam os 4.000 cartões recebidos. Cartões novos entram nas exportações do acervo ou da seleção abaixo.</p>
  </section>;
}

export function FlashcardGenerator({ subjects, onCreated }: { subjects: { name: string }[]; onCreated: (subject: string, theme: string) => void }) {
  const [subject, setSubject] = useState("");
  const [theme, setTheme] = useState("");
  const [count, setCount] = useState(5);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function generate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/flashcards/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subject, theme: theme.trim(), count }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Não foi possível gerar os cartões. Tente novamente.");
      setNotice(`${result.count} cartões pessoais salvos. Eles estão selecionados na revisão abaixo.`);
      onCreated(result.subject, result.theme);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível gerar os cartões."); }
    finally { pending.current = false; setBusy(false); }
  }
  return <details style={{ marginBottom: 24 }}><summary>Gerar novos flashcards para mim</summary><form onSubmit={event => void generate(event)} style={{ marginTop: 16 }}>
    <p className="form-note">A IA usa trechos das apostilas e dos mapas para criar cartões pessoais com fonte. Confira as respostas antes de memorizá-las.</p>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
      <label className="form-field"><span className="form-label">Matéria dos novos cartões</span><select required className="form-input" value={subject} disabled={busy} onChange={event => { setSubject(event.target.value); setTheme(""); }}><option value="">Escolha a matéria</option>{subjects.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}</select></label>
      <label className="form-field"><span className="form-label">Assunto ou dúvida específica</span><input required className="text-input" value={theme} disabled={busy || !subject} minLength={2} maxLength={120} placeholder="Ex.: concordância do verbo haver" onChange={event => setTheme(event.target.value)} /></label>
      <label className="form-field"><span className="form-label">Quantidade de cartões</span><select className="form-input" value={count} disabled={busy} onChange={event => setCount(Number(event.target.value))}>{[3, 5, 8].map(value => <option key={value} value={value}>{value}</option>)}</select></label>
    </div><button type="submit" className="action-button" disabled={busy || !subject || theme.trim().length < 2} style={{ marginTop: 16 }}>{busy ? "Criando cartões com as fontes…" : "Gerar e salvar meus cartões"}</button>
    {notice && <p role="status" className="form-note">{notice}</p>}{error && <p role="alert" className="form-error">{error}</p>}
  </form></details>;
}
