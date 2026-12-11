import { AiBudgetError, budgetModel, estimateAiReservation, reserveAiBudget } from "@/lib/server/ai-budget";
export class AiError extends Error {
  constructor(public readonly code: string, message: string, public readonly status = 502) { super(message); }
}

export function aiConfiguration() {
  return { configured: Boolean(process.env.OPENAI_API_KEY?.trim() && process.env.OPENAI_MODEL?.trim()) };
}

export function responseText(payload: unknown): string {
  if (!payload || typeof payload !== "object") throw new AiError("invalid_ai_response", "Resposta da IA inválida.");
  const value = payload as { status?: string; output?: { type?: string; content?: { type?: string; text?: string }[] }[] };
  if (value.status !== "completed" || !Array.isArray(value.output)) throw new AiError("incomplete_ai_response", "A IA não concluiu a resposta. Tente novamente.");
  const text = value.output.filter((item) => item.type === "message").flatMap((item) => Array.isArray(item.content) ? item.content : []).filter((item) => item.type === "output_text" && typeof item.text === "string").map((item) => item.text).join("\n");
  if (!text || text.length > 60_000) throw new AiError("invalid_ai_response", "A resposta da IA está vazia ou excedeu o limite.");
  return text;
}

// fetch injetável permite verificar falhas e contratos sem chamadas pagas.
export async function generateStructured<T>(options: {
  name: string; schema: Record<string, unknown>; instructions: string; input: string;
  validate: (value: unknown) => T; maxTokens?: number; timeoutMs?: number;
  images?: string[];
}, transport: typeof fetch = fetch): Promise<{ result: T; model: string }> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const configuredModel = process.env.OPENAI_MODEL?.trim();
  const model = configuredModel;
  if (!apiKey || !model) throw new AiError("ai_not_configured", "A IA ainda não foi configurada. Seus textos permanecem salvos.", 503);
  if (options.input.length > 80_000) throw new AiError("ai_input_too_large", "O conteúdo excedeu o limite de geração.", 422);
  if (options.images && (options.images.length > 4 || options.images.some(image => !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > 4_000_000))) throw new AiError("invalid_ai_image", "A figura excedeu o limite de consulta.", 422);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 45_000);
  try {
    const pinnedModel = budgetModel(model);
    let repair = "";
    for (let attempt = 0; attempt < 2; attempt++) {
    await reserveAiBudget(estimateAiReservation({ model: pinnedModel, instructions: options.instructions + repair, input: options.input, schema: options.schema, maxTokens: options.maxTokens ?? 3500, imageCount: options.images?.length ?? 0 }), options.name, pinnedModel);
    if (controller.signal.aborted) throw new AiError("ai_timeout", "A IA demorou além do limite. Tente novamente.", 504);
    const response = await transport("https://api.openai.com/v1/responses", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model: pinnedModel, service_tier: "default", store: false, instructions: options.instructions + repair, input: options.images?.length ? [{ role: "user", content: [{ type: "input_text", text: options.input }, ...options.images.map(image_url => ({ type: "input_image", image_url, detail: "auto" }))] }] : options.input,
        max_output_tokens: options.maxTokens ?? 3500,
        text: { format: { type: "json_schema", name: options.name, strict: true, schema: options.schema } } }),
      cache: "no-store", signal: controller.signal,
    });
    if (!response.ok) throw new AiError(response.status === 429 ? "ai_rate_limited" : "ai_provider_failed", response.status === 429 ? "A IA atingiu o limite de uso. Tente mais tarde." : "A IA não conseguiu atender à solicitação. Seus dados foram preservados.", response.status === 429 ? 429 : 502);
    const raw = responseText(await response.json());
    try { return { result: options.validate(JSON.parse(raw)), model: pinnedModel }; }
    catch (error) {
      if (attempt === 1) throw new AiError("invalid_ai_output", "A resposta da IA não pôde ser validada. Seu conteúdo foi preservado. Tente novamente.");
      const reason = error instanceof Error && /^[a-z_]{3,60}$/.test(error.message) ? error.message : "schema_validation";
      repair = `\nA tentativa anterior falhou na validação (${reason}). Refaça respeitando rigorosamente o schema e os limites. Copie citações literalmente de um único parágrafo de origem, sem corrigir sua ortografia; informe o parágrafo correto. Referências de fontes devem usar exatamente [F1], [F2] etc. sem adicionar página ao identificador. Em mapas, confira uma única raiz, todos os nós conectados, até três níveis preferencialmente e até seis filhos por nó. Não remova evidências nem invente conteúdo para satisfazer a validação.`;
    }
    }
    throw new AiError("invalid_ai_output", "A resposta da IA não pôde ser validada.");
  } catch (error) {
    if (error instanceof AiBudgetError) throw new AiError(error.code, error.message, error.status);
    if (error instanceof AiError) throw error;
    throw new AiError(controller.signal.aborted ? "ai_timeout" : "ai_unavailable", controller.signal.aborted ? "A IA demorou além do limite. Tente novamente." : "Não foi possível conectar à IA.", controller.signal.aborted ? 504 : 502);
  } finally { clearTimeout(timeout); }
}
