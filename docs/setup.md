# Instalação e operação

O backend usa MySQL compatível (MariaDB 11.4 local e TiDB 8.5 em produção), sessões privadas e OpenAI no servidor. A publicação está em https://tjspstudy.vercel.app. Os documentos sobre Supabase e fases anteriores nesta pasta são registros históricos. Este arquivo descreve a configuração vigente.

## Instalar em outro computador ou servidor

1. Instale Node.js 24 e um banco MySQL/MariaDB. Crie um banco vazio UTF-8 e um usuário próprio para a aplicação. A versão do pnpm está fixada em `packageManager`.
2. Na pasta do projeto, execute `corepack enable` e `pnpm install --frozen-lockfile`.
3. Copie `.env.example` para `.env.local`. Configure `DATABASE_URL` e `APP_ORIGIN` com o endereço exato que será usado no navegador. Conexões remotas ao banco exigem TLS; `ssl=false` é aceito somente para banco local.
4. Execute `npm run auth:password` para definir a senha do acesso privado. O arquivo recebe apenas um hash com salt. `TJSP_ALLOWED_USER_ID` e `TJSP_ALLOWED_USER_EMAIL` são opcionais para identificar o único proprietário. Não há cadastro público nem gestão de assinantes nesta versão.
5. Configure `OPENAI_API_KEY` e `OPENAI_MODEL` em `.env.local` ou no gerenciador de segredos da hospedagem. A chave nunca deve usar prefixo `NEXT_PUBLIC_`. Tutor e correções dependem de acesso e saldo na API.
6. Execute `npm run db:migrate`, `npm run db:import-materials`, `npm run db:classify-materials`, `npm run db:import-exercises`, `node scripts/import-map-library.mjs`, `node scripts/import-verified-lessons.mjs`, `node scripts/import-curated-flashcards.mjs`, `node scripts/import-flashcard-package.mjs`, `node scripts/import-memory-games.mjs`, `npm run materials:verify` e `npm run materials:verify-exercises`. Os materiais preparados ficam em `data/private/materials`.
7. Execute `node scripts/import-question-transcriptions.mjs` para validar os arquivos e `node scripts/import-question-transcriptions.mjs --apply` para importar as 500 questões transcritas. O importador preserva IDs e gabaritos, faz a atualização em uma transação e salva backup privado em `work`. Execute `npm run materials:verify`, `npm run build` e `npm start`. Para desenvolvimento: `npm run dev`.
8. Faça o primeiro login para criar o perfil proprietário. Execute `node scripts/import-official-edital.mjs` para importar o edital e vincular a rubrica ao perfil. Se houver mais de um perfil, informe explicitamente `--user=UUID_DO_PROPRIETARIO`. Depois execute `node scripts/import-study-topics.mjs` e `node scripts/import-topic-memory.mjs`. Reinicie o servidor após a importação.

Use `http://127.0.0.1:3000` na configuração local entregue. A aplicação confere a origem de requisições que alteram dados; o endereço de acesso deve coincidir com `APP_ORIGIN`.

## Banco e arquivos privados

O ZIP original continha o código e os esquemas, sem um banco de produção configurado. Foi preparado um banco local separado para validar o projeto. As migrations versionadas estão em `database/migrations`; não altere uma migration já aplicada.

Os PDFs não ficam em `public/`. O banco guarda metadados, páginas indexadas, respostas, tentativas, revisões, redações e conversas. Os PDFs e imagens permanecem em `data/private` e são servidos somente após autenticação. Faça backup tanto do banco quanto dessa pasta. Não publique `data/private`, `.env.local` ou backups em um repositório aberto.

O Dockerfile não inclui segredos nem materiais privados. Na hospedagem, injete as variáveis no ambiente e monte `data/private` em `/app/data/private` como volume persistente. Importe os materiais no banco antes de liberar o acesso. Use HTTPS em produção.

## Publicação na Vercel e TiDB

O projeto `tjspstudy` usa Vercel Hobby e TiDB Starter na região de São Paulo. O limite mensal de gastos do TiDB foi mantido em US$ 0. A implantação atual é uma mesa privada de estudo de um proprietário; uso comercial exige reavaliar as condições do plano da hospedagem. O uso da OpenAI continua com cobrança própria da API.

A transferência inicial levou 21 migrations e os dados de 52 tabelas ao TiDB. Em novembro foram acrescentadas as migrations 0022, 0024 e 0025 para correção imediata, transcrições e controle das explicações, preservando conteúdo e progresso. Sessões de login locais não foram copiadas. O executor de migrations adapta a criação da sequência do tutor e separa adições de colunas e índices para compatibilidade com TiDB, mantendo os checksums dos SQLs originais. As comparações de alternativas editoriais usam SHA-256 para manter a identidade textual sem uma operação correlacionada não suportada pelo otimizador do TiDB.

Os segredos de banco, senha privada e OpenAI estão somente no ambiente de produção. O armazenamento `tjspstudy-private` é privado e está conectado somente à produção por OIDC. `PRIVATE_MATERIAL_STORAGE=vercel-blob` ativa a leitura remota; `BLOB_STORE_ID` vem da conexão. O manifesto `data/curation/private-assets-manifest.json` vincula os caminhos locais a 314 caminhos de arquivos por SHA-256 e tamanho. As rotas continuam exigindo login e aceitam leitura parcial de PDFs. Localmente, o padrão continua sendo `data/private`.

`scripts/prepare-cloud-assets.mjs` prepara o manifesto e `scripts/upload-private-assets.mjs` verifica o conteúdo enviado. Novos materiais precisam ser enviados por um ambiente autorizado para o armazenamento antes de publicar o manifesto atualizado. A compilação normal usa `pnpm build`; `.vercelignore` e o rastreamento do Next excluem `data/private` da implantação. Não conecte Preview ou Development ao armazenamento de produção para contornar falhas de credencial. O ZIP de entrega contém os materiais para restauração local, mas não inclui `.env.local`, `.vercel` nem credenciais.

O banco local e o banco hospedado são independentes depois da transferência inicial. Estudo feito em um endereço não é sincronizado automaticamente com o outro; use o endereço publicado para manter um único histórico na nuvem.

## Perfil e configurações

Configurações permite editar o nome, consultar o e-mail da conta e enviar, trocar ou remover a foto. Nome e foto são salvos juntos no banco; o cabeçalho reflete a alteração imediatamente. O e-mail é informativo e continua vinculado à identidade configurada no servidor. O diagnóstico técnico fica em `/diagnostico`, protegido pela mesma sessão privada.

A migration `0011_profile_avatars.sql` cria o armazenamento de fotos no banco. A API aceita PNG, JPEG ou WebP estático com até 2 MiB e 16 milhões de pixels. O servidor decodifica a imagem, descarta metadados e grava uma versão WebP de até 512 × 512 pixels. A foto só é servida para a sessão do proprietário, sem cache público; o nome original do arquivo não é usado como caminho. O backup do banco inclui o perfil e a foto. A dependência `sharp` deve ser instalada também em produção.

## Aulas gratuitas

O catálogo contém 37 links do NEAF, conferidos até 28/10/2026, e os 23 registros originais auditados em 04/11/2026. Desses 23, há 11 aulas ou orientações públicas, um vídeo introdutório de 2min23s, uma playlist, um canal, sete vídeos privados e dois exclusivos para membros. Não restam registros sem consulta. O manifesto `data/curation/received-lessons-review.json` guarda endereços originais, evidências, duração, classificação e data. A importação idempotente `node scripts/import-verified-lessons.mjs` preserva os IDs e usa também `data/curation/neaf-lessons.json` e o CSV original.

A página `/aulas` permite buscar título, matéria ou canal e filtrar por disciplina e duração. São 48 aulas ou orientações com vídeo público, três materiais complementares e nove registros com restrição. Conteúdo restrito não tem botão de abertura e não é contado como aula gratuita disponível. Conferir o link não equivale a assistir integralmente ou confirmar a vigência jurídica de todo o conteúdo.

O Radar oferece acesso ao catálogo e às aulas do NEAF em uma seção própria. Esses materiais apoiam o estudo e não entram nas contagens de frequência ou desempenho. O cadastro dos links não incorpora transcrições de vídeos às fontes do tutor.

## Materiais recebidos

- Acervo inicial: 15 PDFs, 771 registros de páginas e 6 cadernos de prova. Cinco páginas visuais das apostilas ainda precisam de transcrição; não confunda registros de páginas com texto integral extraído.
- 500 questões corrigíveis das provas de 2014, 2015, 2017, 2018 e 2021, com correspondência entre caderno e gabarito recebido.
- 80 questões de 2013 apenas para consulta, aguardando o gabarito correspondente.
- Gabaritos de 2012 e 2025 disponíveis na biblioteca, sem os respectivos cadernos.
- As apostilas estão preservadas integralmente na biblioteca e indexadas para consulta do tutor.
- 106 exercícios das apostilas estão disponíveis para treino: 96 de Processo Civil e 10 de Direitos das Pessoas com Deficiência. O gabarito editorial é identificado como tal; esses exercícios não entram nos simulados de provas oficiais nem na frequência histórica do Radar.

O inventário das apostilas encontrou 1.168 candidatos, dos quais 1.062 ainda precisam de revisão. Candidatos podem incluir exemplos, instruções ou fragmentos; essa contagem não representa exercícios completos confirmados. Entre os 110 examinados em detalhe, quatro ficaram retidos por contexto visual, enunciado insuficiente ou conflito entre a letra do gabarito e o comentário da própria editora. Não foram corrigidos por inferência. O inventário com fonte e motivos fica em `data/private/materials/apostila-exercises-index.json`; o resultado da importação fica em `data/reports/apostila-import-tjspstudy.json`.

As questões exibem a página original para preservar figuras, alternativas e textos compartilhados. Transcrições antigas em `data/incoming` não são publicadas automaticamente. Os gabaritos são os arquivos recebidos; não se presume que incluam retificações posteriores.

Para novos PDFs, use `npm run materials:extract -- --source CAMINHO_DOS_PDFS --pdftoppm CAMINHO_DO_PDFTOPPM` (Python com pypdf e Poppler), revise a correspondência de cadernos/gabaritos em `scripts/prepare-source-exams.py`, execute `npm run materials:prepare` e só então importe. O preparador valida os anos atualmente recebidos; novos anos precisam de mapeamento e conferência explícitos.

## Tutor, redação e Radar

Os 17 PDFs adicionais de mapas mentais somam 627 páginas com texto disponível para busca. O manifesto separado `data/private/materials/map-library.json` conserva os hashes e a origem; cinco páginas da aula de morfologia foram transcritas mediante inspeção visual. A importação idempotente `node scripts/import-map-library.mjs` preserva os arquivos originais e usa o tipo `mapa_mental`, sem alterar questões ou estatísticas de provas. `/mapas` permite buscar os documentos, abri-los e baixar o PDF original por uma rota autenticada. O gerador também cria novos mapas sobre dúvidas específicas e salva a árvore e as fontes para reabertura.

O simulado misto usa 70 questões: Português 16, Direito 30, Atualidades 4, Matemática 4, Informática 9 e Raciocínio Lógico 7. O servidor aplica o limite de cinco horas e agrupa disciplinas, sorteando questões dentro dos grupos. Tentativas históricas mantêm sua configuração original. A redação é um módulo separado, com rubrica `TJSP-02-2026-v1`, estimativa global de 0 a 40 sem pesos inventados por critério, análise de introdução, desenvolvimento, conclusão e coerência, além de marcações vinculadas a trechos literais.

O tutor usa busca nos materiais privados e envia os trechos recuperados como contexto ao modelo, preservando as referências de documento e página. As respostas geradas são orientação de estudo. Esse funcionamento consiste em recuperação de fontes, sem treinamento personalizado do modelo. A redação salva rascunhos e versões; a correção exige uma rubrica conferida com trechos do edital. O edital oficial 02/2026 e a rubrica correspondente são importados por `scripts/import-official-edital.mjs`, com validação de integridade e correspondência dos trechos. Mesmo com rubrica, feedback da IA não é nota oficial da Vunesp.

O PDF oficial possui 182 páginas; somente as páginas 125 a 156, referentes ao edital, entram no índice de consulta. Cada resposta gerada passa por validação de estrutura e referências antes de ser salva. Se essa validação falhar, o provedor admite uma única nova tentativa dentro do limite total de 45 segundos; ambas as chamadas podem ser cobradas pela API. Erros de rede, limite de uso ou resposta incompleta não acionam essa repetição. Nenhuma resposta inválida é publicada como resultado aprovado.

O Radar distingue frequência no acervo, cobertura de classificação e desempenho do proprietário. Os percentuais não representam probabilidade de cobrança na próxima prova. Classificações por seção do caderno não substituem classificação detalhada por assunto nem a análise do edital.

## Verificação e manutenção

- `npm run check`: TypeScript e lint.
- `npm test`: testes do provedor, provas, redação, tutor, mapas, catálogo de aulas e perfil. Os testes de provas, perfil e mapas usam `MYSQL_TEST_URL` apontando exclusivamente para `tjspstudy_test`. Flashcards e jogos usam a base local `tjspstudy_e2e` com `FLASHCARD_MYSQL_TEST=1` e `MEMORY_MYSQL_TEST=1`; criam perfis temporários próprios. Nunca aponte os testes para a base de estudo.
- `npm run materials:verify`: hashes, páginas, imagens, opções e correspondência de gabaritos.
- `npm run materials:verify-exercises`: reprodução exata do subconjunto conferido e da quarentena das apostilas.
- `npm run verify:env`: presença das variáveis, sem exibir seus valores.

O caderno de erros e as métricas derivam de tentativas corrigidas. Respostas são salvas no servidor e podem ser retomadas. A finalização é transacional e idempotente. O banco de testes do navegador é separado (`tjspstudy_e2e`), sem remover o histórico de estudo.


## Flashcards e jogos de memória

As migrations 0014 a 0018 acrescentam catálogo de cartões, duração das aulas, contexto de erros do tutor, temas e partidas. Importe primeiro os materiais, depois os 24 cartões conferidos, o pacote recebido e os desafios, na ordem indicada na instalação. Os importadores são idempotentes e preservam o progresso pessoal.

O catálogo tem 4.063 cartões: 24 da primeira curadoria, 39 novos alinhados aos temas do edital e 4.000 preservados do pacote recebido. Os 814 cartões de Português do pacote estão agrupados em 16 temas; os novos cartões acrescentam temas específicos. Os filtros incluem matéria, tema e busca pelo assunto ou identificador. Os cartões recebidos permanecem identificados como não revisados. A classificação de temas e a presença de página de origem não garantem a correção integral do conteúdo recebido.

Flashcards apresentam pergunta, resposta e autoavaliação, que agenda a próxima revisão. Os jogos usam 120 desafios (69 lacunas e 51 correções de erro): os 42 originais preservam IDs, e 78 novos aplicam conceitos das páginas conferidas. Sobrevivência combina os desafios e encerra após três erros; os outros modos têm rodadas de até dez desafios. O servidor corrige e salva respostas, vidas, sequência e recorde pessoal, sem enviar respostas futuras ao navegador.

As migrations 0019 a 0021 acrescentam temas, diário de estudo e revisão de aulas. O guia em `data/curation/study-topics.json` desdobra o Anexo VIII nas páginas 154–156 em 125 temas de 13 matérias, incluindo 27 de Português. Todos aparecem no seletor, inclusive os que ainda não têm exercício conferido. Os 27 temas de Português têm pelo menos uma lacuna e uma correção de erro; isso é cobertura inicial, não esgotamento pedagógico de cada tema. O guia abre a fonte do edital e uma pergunta contextualizada no tutor. Páginas relacionadas de apostilas e provas são candidatas localizadas por texto, sem presumir frequência de cobrança. `prepare-study-topics.mjs` reproduz o manifesto; os dois importadores validam fontes e preservam o progresso pessoal.

## Diário de estudo

`/desempenho` exibe sessões com início e última confirmação em horário de São Paulo, tempo ativo, atividade, matéria, tema e autorrelato de aprendizado. O registro funciona independentemente de haver simulados corrigidos. O rastreador central considera a aba visível, em foco e com interação nos últimos 60 segundos; permite pausar e envia intervalos a cada 15 segundos. Questões, jogos, flashcards, tutor e mapas informam contexto. PDFs ou vídeos abertos em outra aba não são cronometrados pela aba do aplicativo.

O servidor limita o crédito ao tempo decorrido, a 30 segundos por intervalo e a um relógio por proprietário, impedindo dupla contagem de abas simultâneas. Repetições de envio são idempotentes; lacunas de mais de 120 segundos não geram tempo retroativo. O diário não soma novamente a duração histórica dos simulados. O campo de aprendizado é um relato editável do estudante, não uma conclusão automática de domínio. Datas, intervalos e notas ficam no banco privado.

Erros dos jogos aparecem em uma seção própria do caderno de erros e agendam o cartão para dez minutos depois. É possível refazer somente esses erros ou abrir uma pergunta no tutor. Erros de provas continuam vinculados à tentativa corrigida, com botão para conversar com o tutor sobre o enunciado, a alternativa escolhida e o gabarito. O chat mostra perguntas, respostas e conversas salvas.

O tutor combina busca local por termos, siglas e expressões com explicações didáticas. As perguntas de continuação preservam o assunto; a geração recebe até 12 mensagens recentes dentro de um limite de contexto. Cada parágrafo apoiado em uma fonte carrega identificadores validados. Quando não há trechos adequados, pode explicar conceitos gerais estáveis, identificados na resposta como não confirmados no acervo. Notícias recentes, vigência legislativa, regras do edital e gabaritos não são presumidos sem fonte adequada; o tutor não navega na internet. Essa ampliação não é treinamento dos pesos do modelo nem garantia de responder corretamente qualquer pergunta.

`node scripts/evaluate-tutor-retrieval.mjs` executa 15 consultas offline no acervo e verifica documento/trecho relevante entre as três primeiras fontes. `node --test tests/tutor-teaching.test.mjs tests/tutor-maps.test.mjs tests/tutor-error-context.test.mjs` verifica recuperação, referências, continuidade, limite do contexto e geração sem fontes. Esses testes não certificam toda a correção pedagógica das respostas.
