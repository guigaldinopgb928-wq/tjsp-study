import { z } from "zod";

export const rubricCriteria = z.array(z.object({ id: z.string().min(1).max(80), label: z.string().min(1).max(255), description: z.string().min(1).max(6000), max_score: z.number().positive().max(1000).nullable() }).strict()).min(1).max(20);
export const structureSections = ["introducao", "desenvolvimento", "conclusao", "coerencia"] as const;
const feedbackSchema = z.object({
  summary: z.string().min(1).max(6000), score_estimate: z.number().nonnegative(),
  criteria: z.array(z.object({ criterion_id: z.string(), score: z.number().nonnegative().nullable(), comment: z.string().min(1).max(3000) }).strict()).min(1).max(20),
  structure: z.array(z.object({ section: z.enum(structureSections), status: z.enum(["adequado", "revisar", "ausente"]), quote: z.string().min(1).max(1000).nullable(), paragraph: z.number().int().positive().nullable(), comment: z.string().min(1).max(2000) }).strict()).length(4),
  annotations: z.array(z.object({ quote: z.string().min(1).max(1000), paragraph: z.number().int().positive(), category: z.enum(["tema", "estrutura", "coerencia", "coesao", "lingua"]), comment: z.string().min(1).max(2000), suggestion: z.string().min(1).max(2000) }).strict()).max(20),
  next_steps: z.array(z.string().min(1).max(1500)).max(8), limitations: z.array(z.string().min(1).max(1500)).min(1).max(8),
}).strict();

export function essayParagraphs(text: string) {
  return [...text.matchAll(/[^\r\n]+/gu)].filter((match) => match[0].trim()).map((match, index) => {
    const trimmed = match[0].trim();
    return { number: index + 1, text: trimmed, start: match.index! + match[0].indexOf(trimmed) };
  });
}

export function validateEssayFeedback(value: unknown, text: string, criteria: z.infer<typeof rubricCriteria>, maxScore: number, scoringMode: string) {
  const feedback = feedbackSchema.parse(value);
  const paragraphs = essayParagraphs(text);
  if (feedback.score_estimate > maxScore || feedback.criteria.length !== criteria.length || new Set(feedback.criteria.map((item) => item.criterion_id)).size !== criteria.length) throw new Error("invalid_criteria_or_total");
  for (const item of feedback.criteria) {
    const criterion = criteria.find((candidate) => candidate.id === item.criterion_id);
    if (!criterion || (scoringMode === "holistic" ? item.score !== null : item.score === null || criterion.max_score === null || item.score > criterion.max_score)) throw new Error("invalid_score");
  }
  if (scoringMode === "weighted" && Math.abs(feedback.criteria.reduce((sum, item) => sum + (item.score ?? 0), 0) - feedback.score_estimate) > 0.01) throw new Error("inconsistent_score");
  if (new Set(feedback.structure.map((item) => item.section)).size !== 4) throw new Error("missing_structure_section");
  function anchor(quote: string, number: number) {
    const paragraph = paragraphs[number - 1];
    // A development section can span consecutive paragraphs. Require a literal
    // match in the original text that starts inside the declared paragraph.
    const index = paragraph ? text.indexOf(quote, paragraph.start) : -1;
    if (!paragraph || index < paragraph.start || index >= paragraph.start + paragraph.text.length) throw new Error("invented_quote_or_location");
    return { start_offset: index, end_offset: index + quote.length };
  }
  const structure = feedback.structure.map((section) => {
    if (section.status === "ausente") {
      if (section.quote !== null || section.paragraph !== null) throw new Error("missing_section_has_quote");
      return section;
    }
    if (section.quote === null || section.paragraph === null) throw new Error("section_without_evidence");
    return { ...section, ...anchor(section.quote, section.paragraph) };
  });
  return { ...feedback, structure, annotations: feedback.annotations.map((item) => ({ ...item, ...anchor(item.quote, item.paragraph) })), scoring_mode: scoringMode, max_score: maxScore, is_official: false };
}

const text = { type: "string" };
const nullableText = { type: ["string", "null"] };
const nullableParagraph = { type: ["integer", "null"] };
export function essayFeedbackJsonSchema(criterionIds: string[]) {
  return { type: "object", additionalProperties: false, properties: {
    summary: text, score_estimate: { type: "number" },
    criteria: { type: "array", items: { type: "object", additionalProperties: false, properties: { criterion_id: { type: "string", enum: criterionIds }, score: { type: ["number", "null"] }, comment: text }, required: ["criterion_id", "score", "comment"] } },
    structure: { type: "array", items: { type: "object", additionalProperties: false, properties: { section: { type: "string", enum: structureSections }, status: { type: "string", enum: ["adequado", "revisar", "ausente"] }, quote: nullableText, paragraph: nullableParagraph, comment: text }, required: ["section", "status", "quote", "paragraph", "comment"] } },
    annotations: { type: "array", items: { type: "object", additionalProperties: false, properties: { quote: text, paragraph: { type: "integer" }, category: { type: "string", enum: ["tema", "estrutura", "coerencia", "coesao", "lingua"] }, comment: text, suggestion: text }, required: ["quote", "paragraph", "category", "comment", "suggestion"] } },
    next_steps: { type: "array", items: text }, limitations: { type: "array", items: text },
  }, required: ["summary", "score_estimate", "criteria", "structure", "annotations", "next_steps", "limitations"] };
}
