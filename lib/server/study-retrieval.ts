import type { Pool, RowDataPacket } from "mysql2/promise";
import type { Citation } from "@/lib/learning-types";

type SourcePage = { document_id: string; title: string; source_type: string; page_number: number; body_text: string; text_sha256: string; extraction_status: string };
type Passage = { text: string; searchText: string; tokenText: string; terms: Map<string, number>; headings: string[][]; isContents: boolean };
type IndexedPage = { source: SourcePage; passages: Passage[]; terms: Set<string> };
type Corpus = { pages: IndexedPage[]; frequency: Map<string, number>; expires: number };
const corpusCache = new WeakMap<Pool, Promise<Corpus>>();
const stopWords = new Set("a ao aos as o os de da das do dos e em na nas no nos um uma umas uns com sem por para pelo pela pelos pelas que qual quais quando como porque porquê onde quem se ser seja são não sim este esta estes estas esse essa esses essas isso isto aquilo eu meu minha me você voces quero queria preciso tenho estou pode poderia favor explique explicar explicação explica entender entendi entendo dúvida sobre acerca exemplo exemplos outro outra outros outras mais menos também ainda então agora novamente melhor simples forma detalhar detalhe passo passos diferença diferenças entre relação mapa mental fazer faça assunto texto conteúdo estudar estudo matéria professor tutor funciona funcionar ajuda ajude resumir resumo mostrar mostre seriam seria são tem têm ter era foram muito até após antes apenas tudo qualquer mesma mesmo relação quer dizer primeira primeiro última último coisa alternativa questão questões correto correta responde responder resposta obrigado obrigada".normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(" "));
// Action words in a question should not outrank its subject; "simples" remains meaningful in math.
stopWords.delete("simples");
for (const word of "identificar identifique usar utiliza utilizar uso aplicar aprender calcular calcule calculo saber ensine ensinar funciona funcionamento entenderia consegue conseguir poderia duvida duvidas to ta pra pro voce fiquei confuso confusa expliquei explicando explica mostrar diga diz ajuda ajudar falando falar assunto assunto exemplos exemplo".split(" ")) stopWords.add(word);

export function normalizeStudyText(text: string) { return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }

// Light inflection normalization preserves distinctions such as processo/processual.
function termKey(term: string): string {
  if (term.length > 5 && term.endsWith("oes")) return `${term.slice(0, -3)}ao`;
  if (term.length > 5 && term.endsWith("ais")) return `${term.slice(0, -3)}al`;
  if (term.length > 5 && term.endsWith("ores")) return term.slice(0, -2);
  if (term.length > 5 && term.endsWith("eres")) return term.slice(0, -2);
  if (term.length > 3 && term.endsWith("s") && !term.endsWith("is") && !term.endsWith("us")) return term.slice(0, -1);
  return term;
}

function tokens(text: string): string[] {
  return (normalizeStudyText(text).replace(/(\p{L})-\s*\n\s*(\p{L})/gu, "$1$2").match(/[\p{L}\p{N}]{2,}/gu) ?? []).filter((term) => !stopWords.has(term)).map(termKey);
}

function countTerms(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const term of tokens(text)) counts.set(term, (counts.get(term) ?? 0) + 1);
  return counts;
}

function passages(text: string): Passage[] {
  const result: Passage[] = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + 1650, text.length);
    if (end < text.length) {
      const boundary = Math.max(text.lastIndexOf("\n", end), text.lastIndexOf(". ", end));
      if (boundary > start + 1100) end = boundary + 1;
    }
    const excerpt = `${start ? "… " : ""}${text.slice(start, end).trim()}${end < text.length ? " …" : ""}`;
    const headings = excerpt.split("\n").map((line) => line.trim()).filter((line) => line.length < 90 && /[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{3}/.test(line) && !/[a-záéíóúâêôãõç]/.test(line)).map(tokens).filter((heading) => heading.length > 0);
    const isContents = (excerpt.match(/\.{5,}/g)?.length ?? 0) >= 3;
    result.push({ text: excerpt, searchText: normalizeStudyText(excerpt), tokenText: tokens(excerpt).join(" "), terms: countTerms(excerpt), headings, isContents });
    if (end === text.length) break;
    const next = Math.max(start + 1, end - 240);
    const boundary = text.indexOf(" ", next);
    start = boundary >= next && boundary < end ? boundary + 1 : next;
  }
  return result;
}

export function reviewedStudyText(source: SourcePage): string {
  // Visual review of the original PDF confirmed this editorial contradiction.
  // Keep stored text/PDF intact; explicitly mark the omission in retrieved context.
  if (source.document_id === "af8ab21c-d682-582f-bb2e-070645d91c78" && source.page_number === 65) {
    return source.body_text.replace(/ERRADO:\s*[“"]a você[”"]\s*ou\s*[“"]\s*a ela[”"]/u,
      "[Nota de revisão: exemplo editorial contraditório omitido. A linha rotulada ERRADO conflita com a regra sem crase explicada acima. Não a reproduza como orientação; consulte o PDF original e indique essa limitação.]");
  }
  return source.body_text;
}

export function indexStudyPages(rows: SourcePage[]): Corpus {
  const frequency = new Map<string, number>();
  const pages = rows.filter((row) => row.extraction_status === "extraido" && row.body_text.trim()).map((source) => {
    const chunks = passages(reviewedStudyText(source));
    const terms = new Set(chunks.flatMap((chunk) => [...chunk.terms.keys()]));
    for (const term of terms) frequency.set(term, (frequency.get(term) ?? 0) + 1);
    return { source, passages: chunks, terms };
  });
  return { pages, frequency, expires: Date.now() + 60_000 };
}

async function sourceCorpus(db: Pool): Promise<Corpus> {
  const cached = corpusCache.get(db);
  if (cached) { const corpus = await cached; if (corpus.expires > Date.now()) return corpus; }
  const pending = (async () => {
    // Ranking scans every extracted page locally. Only selected passages leave this server.
    const [rows] = await db.query<RowDataPacket[]>("SELECT p.document_id, p.page_number, p.body_text, p.text_sha256, p.extraction_status, d.title, d.source_type FROM source_pages p JOIN source_documents d ON d.id = p.document_id WHERE d.source_type IN ('apostila', 'prova', 'edital', 'mapa_mental') AND p.extraction_status = 'extraido' ORDER BY p.document_id, p.page_number");
    return indexStudyPages(rows as SourcePage[]);
  })();
  corpusCache.set(db, pending);
  try { return await pending; }
  catch (error) { corpusCache.delete(db); throw error; }
}

// These are query aliases, not facts or extra teaching sources. Expansion only
// makes already indexed passages discoverable in the learner's vocabulary.
const queryAliases: {match: RegExp; terms: string}[] = [
  {match:/\b(?:por cento|percentuais?|percentagem)\b|\d\s*%/,terms:"porcentagem percentual"},
  {match:/\b(?:regra de tres|proporcao|proporcionalidade)\b/,terms:"regra proporção proporcionalidade"},
  {match:/\b(?:primeiro grau|1[º°o]? grau)\b/,terms:"equação"},
  {match:/\b(?:concordancia|houveram|havia|haviam|houve)\b/,terms:"concordância verbo haver impessoal"},
  {match:/\b(?:crase|acento grave|a craseado)\b/,terms:"crase preposição artigo"},
  {match:/\b(?:referencia pronominal|retomada|retoma)\b/,terms:"coesão pronome"},
  {match:/\b(?:se .* entao|implicacao|condicionais)\b/,terms:"condicional proposição"},
  {match:/\b(?:tabela verdade|conectivos|conjuncao|disjuncao)\b/,terms:"proposição conjunção disjunção"},
  {match:/\b(?:excel|planilha|planilhas)\b/,terms:"excel planilha célula fórmula"},
  {match:/\b(?:cpu|processador|unidade central de processamento)\b/,terms:"CPU processador"},
  {match:/\b(?:memoria ram|volatil|desliga)\b/,terms:"memória RAM volátil"},
  {match:/\b(?:phishing|email falso|e mail falso|golpe por email)\b/,terms:"phishing segurança informação"},
  {match:/\b(?:lbi|pcd|estatuto da pessoa com deficiencia)\b/,terms:"pessoa deficiência inclusão"},
  {match:/\b(?:cf|cf88|constituicao federal)\b/,terms:"constituição constitucional"},
  {match:/\b(?:cpc|processo civil)\b/,terms:"processo civil"},
  {match:/\b(?:cpp|processo penal)\b/,terms:"processo penal"},
  {match:/\b(?:cp|codigo penal)\b/,terms:"código penal"},
  {match:/\b(?:lia|lei de improbidade)\b/,terms:"improbidade administrativa"},
  {match:/\b(?:ncgj|normas da corregedoria)\b/,terms:"normas corregedoria"},
  {match:/\b(?:edital|redacao|nota|pontuacao|duracao|quantas questoes)\b/,terms:""},
];
const structuralTerms = new Set(tokens("edital prova conteúdo programático tema temas consta constam parte capítulo seção"));
const shortCodes = new Set(["cf","cf88","cpc","cpp","cp","lbi","pcd","lia","ncgj"]);
const subjectTerms = new Set(tokens("português matemática raciocínio lógico informática direito penal processual civil constitucional administrativo atualidades"));
function queryTerms(question: string) {
  const normalized = normalizeStudyText(question);
  const terms = [...new Set(tokens(question))].filter(term => term !== "simples" || /\b(?:juro|juros|regra|capital|taxa)\b/.test(normalized)).slice(0,32);
  const weights = new Map(terms.map(term=>[term,shortCodes.has(term)?0.15:structuralTerms.has(term)&&terms.length>2?0.25:1]));
  for (const alias of queryAliases) if (alias.match.test(normalized)) for(const term of tokens(alias.terms)) if(!weights.has(term))weights.set(term,0.65);
  return weights;
}

export function rankStudySources(corpus: Corpus, question: string, previousQuestions: string[] = []): Citation[] {
  const weights = queryTerms(question);
  const current = [...weights.keys()];
  const normalizedQuestion = normalizeStudyText(question);
  const followUp = current.length === 0 || /^[\s\d.,%+−*=/()º°-]+$/.test(question) || /\b(isso|isto|essa|esse|esses|essas|outr[oa]|anterior|continu[ae]|entendi|entendo|simplifique|simplificar|facil|facilitar)\b/.test(normalizedQuestion) || /^(eu\s+)?(sim|nao|acho|acredito|penso|escolho|marquei|respondi|porque|pois|minha resposta|a resposta)\b/.test(normalizedQuestion);
  if (followUp) {
    let found = 0;
    // Walk past generic follow-ups so the subject survives several turns of explanation.
    for (const text of previousQuestions.slice(-12).reverse()) {
      const terms = [...queryTerms(text).keys()].filter((term) => corpus.frequency.has(term)).slice(0, 16);
      if (!terms.length) continue;
      for (const term of terms) if (!weights.has(term)) weights.set(term, found === 0 ? 0.75 : 0.4);
      if (++found >= 2) break;
    }
  }
  if (!weights.size) return [];
  const relevant = [...weights].filter(([term]) => corpus.frequency.has(term));
  if (!relevant.length) return [];
  const article = normalizedQuestion.match(/\bart(?:igo)?\.?\s*(\d{1,4})\b/)?.[1];
  const articlePattern = article ? new RegExp(`\\bart(?:igo)?\\.?\\s*${article}(?!\\d)`, "i") : null;
  const wantsExamRules = /\b(edital|vunesp|prova|redacao)\b/.test(normalizedQuestion) && /\b(criterio|criterios|duracao|nota|pontuacao|quantas|quantos|tempo|horas|linhas|elimina|eliminacao)\b/.test(normalizedQuestion);
  const focus = [...weights].filter(([term, weight]) => weight >= 0.7 && !structuralTerms.has(term) && !shortCodes.has(term) && corpus.frequency.has(term)).map(([term]) => term);
  const phrases = focus.slice(0,-1).map((term,index) => `${term} ${focus[index+1]}`);
  const ranked = corpus.pages.flatMap((page) => {
    let best: { text: string; score: number; matched: Set<string> } | null = null;
    for (const passage of page.passages) {
      let score = 0;
      const matched = new Set<string>();
      for (const [term, weight] of relevant) {
        const count = passage.terms.get(term) ?? 0;
        if (!count) continue;
        matched.add(term);
        const idf = Math.log(1 + corpus.pages.length / (corpus.frequency.get(term) ?? 1));
        score += weight * idf * (1 + Math.min(2, count - 1) * 0.12);
      }
      // Coverage favors a passage joining concepts over repetitive isolated keywords.
      score *= 0.55 + matched.size / relevant.length;
      // Compact section headings favor the explanation over incidental mentions or a contents page.
      const headingCoverage = Math.max(0, ...passage.headings.map((heading) => heading.filter((term) => weights.has(term)).length / heading.length));
      score *= 1 + headingCoverage * 0.8;
      const passageTokens = passage.tokenText;
      if (focus.length && !focus.some(term => matched.has(term))) score *= 0.15;
      const phraseMatches = phrases.filter(phrase => passageTokens.includes(phrase)).length;
      score *= 1 + Math.min(2, phraseMatches) * 0.65;
      if (passage.isContents) score *= 0.25;
      if (page.source.source_type === "apostila") score *= 1.3;
      if (articlePattern?.test(passage.searchText)) score *= 2.5;
      if (wantsExamRules && page.source.source_type === "edital") score *= 2;
      // Subject names in a document title disambiguate short questions without
      // fabricating a discipline tag for sections of a mixed-subject apostila.
      const titleTerms = new Set(tokens(page.source.title));
      const explicitSubjects = tokens(question).filter(term=>subjectTerms.has(term));
      if (explicitSubjects.some(term=>titleTerms.has(term))) score *= 1.2;
      if (score > 0 && (!best || score > best.score)) best = { text: passage.text, score, matched };
    }
    return best ? [{ page, ...best }] : [];
  }).sort((a, b) => b.score - a.score || a.page.source.document_id.localeCompare(b.page.source.document_id) || a.page.source.page_number - b.page.source.page_number);
  const selected: typeof ranked = [];
  const docCount = new Map<string, number>();
  const topScore = ranked[0]?.score ?? 0;
  const hashes = new Set<string>();
  while (selected.length < 6 && ranked.length) {
    let best = -1, bestScore = -1;
    ranked.forEach((candidate, index) => {
      if (candidate.score < topScore * 0.32 || hashes.has(candidate.page.source.text_sha256)) return;
      const penalty = 1 + (docCount.get(candidate.page.source.document_id) ?? 0) * 0.18;
      const score = candidate.score / penalty;
      if (score > bestScore) { best = index; bestScore = score; }
    });
    if (best < 0) break;
    const [candidate] = ranked.splice(best, 1);
    selected.push(candidate);
    hashes.add(candidate.page.source.text_sha256);
    docCount.set(candidate.page.source.document_id, (docCount.get(candidate.page.source.document_id) ?? 0) + 1);
  }
  return selected.map(({ page, text }, index) => ({ id: `F${index + 1}`, sourceType: page.source.source_type, documentId: page.source.document_id, title: page.source.title, page: Number(page.source.page_number), excerpt: text, sha256: page.source.text_sha256, extractionStatus: page.source.extraction_status, href: `/api/materials/${page.source.document_id}#page=${page.source.page_number}` }));
}

export async function retrieveSources(db: Pool, question: string, previousQuestions: string[] = []): Promise<Citation[]> {
  return rankStudySources(await sourceCorpus(db), question, previousQuestions);
}
