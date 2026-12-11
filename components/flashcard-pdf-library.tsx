"use client";

import { useState } from "react";
type Download = { id: string; title: string; kind: string; size: number };
export function FlashcardPdfLibrary({ files }: { files: Download[] }) {
  const [selected, setSelected] = useState("");
  const [opened, setOpened] = useState("");
  const pdfs = files.filter(file => file.kind === "pdf").sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
  const file = pdfs.find(item => item.id === selected);
  const preview = pdfs.find(item => item.id === opened);
  return <section className="status-note" aria-labelledby="flashcard-pdfs-title" style={{ margin: "24px 0" }}>
    <h3 className="panel-title" id="flashcard-pdfs-title">PDFs de flashcards por matéria</h3>
    <p className="form-note">Escolha um dos {pdfs.length} PDFs originais. Você pode ler aqui e baixar somente a matéria que quiser.</p>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "end" }}>
      <label className="form-field"><span className="form-label">Matéria do PDF</span><select className="form-input" value={selected} onChange={event => { setSelected(event.target.value); setOpened(""); }}><option value="">Selecione uma matéria</option>{pdfs.map(item => <option value={item.id} key={item.id}>{item.title.replace(" — flashcards (PDF)", "")}</option>)}</select></label>
      <button className="action-button" disabled={!file} onClick={() => setOpened(selected)}>Ler PDF aqui</button>
      {file && <a className="action-button secondary" href={`/api/flashcards/files/${file.id}?download=1`} download>Baixar este PDF</a>}
    </div>
    {preview && <div style={{ marginTop: 20 }}><div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}><p className="form-label">{preview.title}</p><button className="action-button secondary" onClick={() => setOpened("")}>Fechar leitura</button></div><iframe title={`Leitura de ${preview.title}`} src={`/api/flashcards/files/${preview.id}`} style={{ width: "100%", height: "70vh", minHeight: 360, border: "1px solid var(--border)", borderRadius: 12 }} /><p className="form-note">Se o navegador não exibir o PDF, <a href={`/api/flashcards/files/${preview.id}`} target="_blank" rel="noreferrer">abra a leitura em outra aba</a>.</p></div>}
    <details style={{ marginTop: 20 }}><summary>Opcional: baixar todos os PDFs de uma vez</summary><p><a className="action-button secondary" href="/api/flashcards/files/pacote-original?download=1" download>Baixar pacote original completo (ZIP)</a></p><p className="form-note">O ZIP contém o pacote recebido de 4.000 cartões. Cartões novos da IA ficam na sua lista de revisão e podem ser exportados separadamente.</p></details>
  </section>;
}
