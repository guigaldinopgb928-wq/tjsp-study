# TJ-SP Study — Diagnóstico da Fase 0

## Resultado executado

- `pnpm check`: aprovado (TypeScript e ESLint).
- `GET /api/health`: `200`.
- `GET /api/diagnostics` sem sessão: `401`, sem dados sensíveis.
- `POST /api/ai/health` sem sessão: `401`; `GET` no mesmo endpoint: `405`.
- Variáveis presentes no ambiente: URL/chave pública Supabase, allowlist privada, service role server-only, OpenAI key e modelo.
- Supabase MCP `list_projects`: `projects: []`; a organização está visível, mas nenhum projeto está autorizado/visível para o conector.
- Consulta read-only ao endpoint REST configurado: indisponível a partir do ambiente (`URLError`); nenhuma contagem real foi inventada.

## OpenAI

- A chave foi substituída pelo cartão seguro e nunca foi impressa.
- A primeira chamada mínima retornou `400 invalid_request_error / integer_below_min_value`; o endpoint foi corrigido de 8 para 16 tokens.
- O modelo configurado continuou retornando `404 model_not_found` e não pertence ao catálogo da conta.
- `GET /v1/models` respondeu `200` com 133 modelos.
- Uma chamada server-side com `gpt-4.1-mini`, identificado no catálogo da própria conta, respondeu `200`.
- O sistema não deve substituir silenciosamente o modelo configurado: o ambiente precisa receber o ID completo de um modelo válido, por exemplo `gpt-4.1-mini`.

## Fixture isolada

A rota `/teste-tecnico` é ativada apenas com `ENABLE_TEST_FIXTURES=true` no processo de desenvolvimento e fica fora do grupo autenticado somente para viabilizar teste técnico local. A produção deve manter a flag desligada.

Teste realizado no navegador:

1. cronômetro iniciou;
2. alternativa A foi selecionada;
3. navegação para outra questão funcionou;
4. retorno preservou a resposta;
5. segunda execução finalizou com uma resposta errada intencional;
6. correção exibiu `2/3`;
7. estado foi salvo em `localStorage` do namespace da fixture, sem Supabase e sem estatísticas reais.

## Bloqueios para prova real

1. Nenhum projeto Supabase aparece no conector e a URL configurada não respondeu; não há contagem confiável de provas, questões ou gabaritos.
2. Não há sessão autenticada do usuário autorizado para validar Auth/RLS pelo endpoint.
3. O modelo configurado precisa ser substituído por um ID completo presente no catálogo.
4. O fluxo de prova real, persistência `attempt_items`, correção com `answer_keys` e caderno de erros permanece aguardando Supabase acessível.
