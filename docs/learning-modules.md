# Tutor, redações e radar

Todos os endpoints abaixo exigem a sessão privada. O navegador não recebe chave de IA nem credenciais do banco. O acervo é o banco privado do único usuário autorizado; não há cadastro público multiusuário.

## Tutor

`GET /api/tutor` lista conversas; `GET /api/tutor?threadId=UUID` reabre até as últimas 100 mensagens. `POST /api/tutor` recebe `question`, `threadId` opcional e `sourcesOnly` opcional.

A recuperação é textual, limitada a seis páginas extraídas de apostilas, provas e editais. Gabaritos são excluídos. As citações registram documento, página, trecho e hash do texto. O link abre o PDF autenticado. Uma resposta sem fontes suficientes é recusada. Fontes históricas não comprovam a vigência atual de uma lei. Conversas guardam rascunhos de IA, não respostas oficiais.

## Redação

`POST /api/essays` cria título, tema e texto original. `POST /api/essays/UUID` acrescenta uma versão com `text` e `baseVersionId`. A base deve ser a versão mais recente conhecida: edições concorrentes retornam 409, preservando o editor. Originais e versões anteriores não são sobrescritos. `GET /api/essays/UUID` retorna versões e correções desse usuário.

`POST /api/essays/UUID/feedback` exige `versionId` e `rubricId`. A correção é sempre uma estimativa não oficial. O servidor verifica notas contra os limites da rubrica, exige todos os critérios sem duplicação e rejeita anotações que não citem literalmente o texto. O feedback fica associado à versão exata e à rubrica exata; repetir a solicitação reutiliza a correção salva.

Nenhum edital foi fornecido no acervo inicial. Nenhuma rubrica Vunesp foi inventada ou semeada. Depois de importar um edital como `source_type=edital`, `POST /api/essays/rubrics` permite cadastrar uma rubrica conferida pelo usuário, com:

- `version`, `title`, `documentId`, `pageStart`, `pageEnd`;
- `sourceExcerpt`: transcrição contínua de um trecho das páginas indicadas;
- `criteria`: lista `{ id, label, description, max_score }`;
- `maxScore`: soma dos limites;
- `verifiedAgainstSource: true`: confirmação humana da conferência de critérios e pontos com o edital.

O servidor confere a transcrição com as páginas extraídas e guarda o hash do PDF. A declaração humana não é substituída por uma inferência da IA. Alterar o arquivo-fonte invalida o uso da rubrica; mudanças de critérios exigem uma nova versão. O cadastro existente não é editável pelas APIs.

## Radar

`GET /api/radar` calcula a amostra por ano sobre questões importadas de documentos do tipo `prova`, excluindo apostilas e fixtures. Tópicos sugeridos por importadores não contam como conferidos. `POST /api/radar/classifications` registra a revisão de uma questão existente com `questionId`, `topicId`, `reviewed: true`.

A frequência mostra tanto o denominador de todas as questões importadas quanto o das classificadas. Sem revisão, o ranking fica vazio e a quantidade não classificada permanece explícita. O desempenho usa apenas respostas não vazias de tentativas corrigidas; repetições contam como respostas, não como questões únicas. Não são geradas tendências ou previsões da banca a partir dessa amostra parcial.

## IA e operação

A IA usa Responses API, saída JSON estruturada e `store: false`, com modelo configurável por `OPENAI_MODEL`. A chave permanece exclusivamente em `OPENAI_API_KEY` no servidor. O envio de uma solicitação de geração transmite o texto e os trechos necessários à OpenAI; o histórico persistente do aplicativo fica no banco privado. `store: false` não substitui as políticas de retenção do provedor.

Há limite de 30 solicitações de geração por hora/usuário, contado em transação, timeout de 45 segundos e validação de saída antes de salvar. Falhas não retornam o corpo bruto do provedor nem segredos. Os testes `tests/ai-provider.test.mjs` usam transportes simulados, sem custo de API.

Referência do contrato HTTP: [OpenAI Responses API](https://platform.openai.com/docs/api-reference/responses/create).
