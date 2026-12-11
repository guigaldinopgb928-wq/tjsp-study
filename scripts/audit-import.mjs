import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const base = path.join(root, "data/incoming/TJSP_MANUS_TEXTO");
const reportDir = path.join(root, "data/reports");
fs.mkdirSync(reportDir, { recursive: true });

const expected = { 2013: 80, 2014: 100, 2015: 100, 2017: 100, 2018: 100, 2021: 100 };
const expectedVersions = { 2014: 4, 2015: 1, 2017: 2, 2018: 2, 2021: 1 };
const candidatePath = path.join(base, "QUESTOES_CANDIDATAS_ESTRUTURADAS.jsonl");
const candidates = fs.readFileSync(candidatePath, "utf8").split(/\r?\n/).filter(Boolean).map((line, index) => {
  try { return { ...JSON.parse(line), line: index + 1 }; }
  catch (error) { return { parse_error: String(error), line: index + 1 }; }
});

const visualPages = parseVisualPages(fs.readFileSync(path.join(base, "ALERTAS_ITENS_VISUAIS.txt"), "utf8"));
const answerData = JSON.parse(fs.readFileSync(path.join(base, "GABARITOS_OFICIAIS_SELECIONADOS.json"), "utf8"));
const records = [];
const errors = [];
const warnings = [];
const byYear = new Map();

for (const item of candidates) {
  const year = Number(item.ano);
  const number = Number(item.numero);
  const issues = [];
  if (!expected[year]) issues.push("ano_nao_esperado");
  if (!Number.isInteger(number) || number < 1) issues.push("numero_invalido");
  if (!item.segmento_bruto?.trim()) issues.push("texto_vazio");
  if (!Number.isInteger(Number(item.pagina_pdf))) issues.push("pagina_ausente");
  if (!item.coluna) issues.push("coluna_ausente");
  const alternatives = item.alternativas_visiveis;
  if (!alternatives || !["A", "B", "C", "D", "E"].every((key) => alternatives[key] === true)) issues.push("alternativas_A_E_incompletas");
  if (visualPages.get(year)?.has(Number(item.pagina_pdf))) issues.push("pagina_com_alerta_visual");
  if (item.requer_validacao !== true) issues.push("sem_flag_de_validacao");
  const key = `${year}:${number}`;
  if (byYear.has(key)) issues.push("duplicidade_ano_numero");
  byYear.set(key, item.line);
  const status = issues.length ? "quarentena" : "staging_revisao_manual";
  records.push({ line: item.line, year, number, page: Number(item.pagina_pdf), column: item.coluna, status, issues });
}

for (const [yearText, expectedCount] of Object.entries(expected)) {
  const year = Number(yearText);
  const rows = records.filter((record) => record.year === year);
  const unique = new Set(rows.map((record) => record.number));
  if (rows.length !== expectedCount) errors.push(`${year}: esperado ${expectedCount}, encontrado ${rows.length}`);
  if (unique.size !== rows.length) errors.push(`${year}: há números duplicados`);
  const expectedKeyVersion = expectedVersions[year];
  if (expectedKeyVersion && Number(answerData[String(year)]?.versao) !== expectedKeyVersion) {
    errors.push(`${year}: versão de gabarito não coincide com a correspondência inicial`);
  }
  if (year === 2013 && answerData[String(year)]) warnings.push("2013: não há gabarito autorizado; manter sem correção automática");
}

for (const orphanYear of [2012, 2025]) {
  if (answerData[String(orphanYear)]?.relacao_com_prova === "SEM_PROVA_ENVIADA") warnings.push(`${orphanYear}: gabarito órfão preservado, sem criação de questões`);
}
if (answerData["2021"]?.versao === 1) warnings.push("2021 V1: dupla conferência manual obrigatória antes de liberar correção");
warnings.push("JSONL é staging candidato; nenhum registro foi marcado como publicado ou validado");
warnings.push("Itens em páginas com alerta visual permanecem em quarentena até conferência fiel do original");

const summary = {
  generated_at: new Date().toISOString(),
  source: "QUESTOES_CANDIDATAS_ESTRUTURADAS.jsonl",
  total_records: records.length,
  by_year: Object.fromEntries(Object.entries(expected).map(([year]) => [year, records.filter((record) => record.year === Number(year)).length])),
  expected_counts: expected,
  unique_year_question_pairs: byYear.size,
  visual_pages: Object.fromEntries([...visualPages].map(([year, pages]) => [year, [...pages].sort((a, b) => a - b)])),
  quarantine_count: records.filter((record) => record.status === "quarentena").length,
  manual_review_count: records.filter((record) => record.status === "staging_revisao_manual").length,
  publishable_count: 0,
  errors,
  warnings,
  records,
};

fs.writeFileSync(path.join(reportDir, "import-audit.json"), `${JSON.stringify(summary, null, 2)}\n`);
fs.writeFileSync(path.join(reportDir, "import-audit.md"), renderMarkdown(summary));
console.log(JSON.stringify({ ...summary, records: undefined }, null, 2));
if (errors.length) process.exitCode = 1;

function parseVisualPages(text) {
  const result = new Map();
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^(\d{4}):.*?\[([^\]]*)\]/);
    if (!match) continue;
    const year = Number(match[1]);
    const pages = (match[2].match(/\d+/g) ?? []).map(Number);
    if (!result.has(year)) result.set(year, new Set());
    for (const page of pages) result.get(year).add(page);
  }
  return result;
}

function renderMarkdown(report) {
  const lines = ["# Auditoria de importação", "", `Gerado em: ${report.generated_at}`, "", `- Registros lidos: **${report.total_records}**`, `- Pares ano/questão únicos: **${report.unique_year_question_pairs}**`, `- Em quarentena visual ou estrutural: **${report.quarantine_count}**`, `- Em staging para revisão manual: **${report.manual_review_count}**`, `- Publicáveis nesta etapa: **${report.publishable_count}**`, "", "## Contagens", "", "| Ano | Encontradas | Esperadas |", "|---:|---:|---:|"];
  for (const [year, count] of Object.entries(report.by_year)) lines.push(`| ${year} | ${count} | ${report.expected_counts[year]} |`);
  lines.push("", "## Decisões de segurança", "", "Nenhuma questão foi publicada. O gabarito de 2013 continua ausente; 2012 e 2025 continuam órfãos; 2021 V1 exige dupla conferência; páginas com alertas visuais ficam bloqueadas.", "", "## Avisos", "", ...report.warnings.map((warning) => `- ${warning}`));
  if (report.errors.length) lines.push("", "## Erros", "", ...report.errors.map((error) => `- ${error}`));
  return `${lines.join("\n")}\n`;
}
