type ExportCard = { id: string; externalId: string | null; subject: string; theme: string; topic: string; front: string; back: string; sourceTitle: string; page: number; href: string; reviewStatus: string };
const spreadsheetCell = (value: unknown) => {
  const text = String(value ?? "");
  let start = 0;
  while (start < text.length && (text.charCodeAt(start) <= 32 || /\s/u.test(text[start]))) start++;
  const safe = start < text.length && "=+@-".includes(text[start]) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};
const tsvCell = (value: string) => `"${value.replace(/\t/g, " ").replace(/\r?\n/g, " ").replaceAll('"', '""')}"`;
const reviewLabel = (status: string) => status === "gerado_ia" ? "Pessoal, gerado por IA; confira a fonte" : status === "recebido" ? "Recebido, ainda não revisado" : "Conferido com a fonte";
export function exportFlashcards(cards: ExportCard[], format: "csv" | "json" | "anki") {
  if (format === "json") return { mime: "application/json; charset=utf-8", extension: "json", body: JSON.stringify({ version: 1, count: cards.length, cards }, null, 2) + "\n" };
  if (format === "anki") {
    const rows = cards.map(card => [tsvCell(`[${card.externalId ?? card.id}] ${card.front}`), tsvCell(`${card.back} — Fonte: ${card.sourceTitle}, página ${card.page}. ${reviewLabel(card.reviewStatus)}.`), tsvCell(`${card.subject.replace(/\s/g, "_")} ${card.theme.replace(/\s/g, "_")}`)].join("\t"));
    return { mime: "text/tab-separated-values; charset=utf-8", extension: "tsv", body: "#separator:Tab\n#html:false\n#columns:Frente\tVerso\tTags\n#tags column:3\n" + rows.join("\n") + "\n" };
  }
  const header = ["ID", "Matéria", "Tema", "Assunto", "Pergunta", "Resposta", "Fonte", "Página", "Revisão"];
  const rows = cards.map(card => [card.externalId ?? card.id, card.subject, card.theme, card.topic, card.front, card.back, card.sourceTitle, card.page, reviewLabel(card.reviewStatus)]);
  return { mime: "text/csv; charset=utf-8", extension: "csv", body: "\uFEFF" + [header, ...rows].map(row => row.map(spreadsheetCell).join(";")).join("\r\n") + "\r\n" };
}
