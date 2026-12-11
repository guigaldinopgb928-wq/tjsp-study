# TJ-SP Study — Plano técnico e de produto

## Fase 0: arquitetura, riscos e sequência

1. O frontend será Next.js App Router com React, TypeScript estrito, Tailwind CSS e componentes acessíveis.
2. O servidor Webdev e o banco MySQL/TiDB gerenciado internamente pelo projeto serão a fonte de verdade; a aplicação não dependerá do Supabase para persistência.
3. O gabarito oficial ficará em coluna/tabela acessível apenas no servidor; o cliente receberá somente alternativas e respostas do usuário.
4. Rotas e Server Actions autenticadas validarão sessão, proprietário da tentativa, estado e idempotência antes de corrigir.
5. A importação será feita por staging: texto original, páginas/colunas, hash, parser, relatório de pendências e revisão antes da publicação.
6. Elementos visuais, fórmulas, tabelas e gráficos ausentes bloquearão a questão; nenhum conteúdo será inventado para liberar item.
7. A taxonomia editorial das apostilas será separada da classificação no edital 2026 e da vigência legislativa.
8. A primeira migração cria o núcleo privado e o dashboard vazio; a segunda cria provas, questões, alternativas, gabaritos protegidos e tentativas.
9. A ordem de dados será: materiais e edital → staging → validação → publicação → prova → submissão → correção → caderno de erros.
10. IA, redação e simulado 2026 entram somente após o ciclo real de prova histórica e dados validados.

## Escopo aprovado

A aplicação é exclusivamente pessoal, sem cadastro público, cobrança, assinatura, pagamentos ou multiusuário. O projeto começa sem questões, apostilas ou legislação embutidas até que os arquivos correspondentes sejam enviados. Estados vazios devem declarar claramente que os materiais ainda não foram importados.

## Abordagem de implementação

### Frontend

- `app/` contém rotas App Router, layouts e páginas protegidas.
- `components/` concentra shell, navegação, cartões de estado, formulários e componentes de questão.
- `lib/` contém acesso server-only ao banco interno, validações Zod, tipos derivados e utilitários de segurança.
- A interface usará grupos de navegação Aprender, Treinar, Analisar e Organizar.
- O dashboard inicial terá meta, continuidade, progresso e pendências em estados honestos; métricas sem dados mostrarão "Ainda não há dados".

### Backend e segurança

- Route Handlers/Server Actions no Next.js serão a única via de operações sensíveis.
- `DATABASE_URL` e `OPENAI_API_KEY` nunca serão importadas em módulos client, logadas ou enviadas ao navegador.
- A sessão própria será validada no servidor; o usuário único autorizado será controlado por configuração e `app_sessions`, sem signup público.
- A correção será uma transação idempotente no banco, com tentativa congelada, verificação de dono e controle de concorrência.
- A busca e a criação de tentativa usarão views/RPCs sem `official_correct_option`; a correção server-side consultará a fonte protegida somente depois da submissão.

### Banco e dados

- Migrations em `database/migrations/` criarão perfis privados, edital/versões, disciplinas/taxonomia, fontes, provas, questões, alternativas, gabaritos, tentativas, respostas, erros, revisões, staging e auditoria.
- O esquema enviado futuramente será tratado como base: será revisado contra RLS, unicidade, versionamento de gabarito e ausência de vazamento.
- O conteúdo histórico manterá ano, versão, número, página, disciplina, tópico, status de verificação, origem e flags histórico/atualizado.
- A importação será idempotente por chaves naturais e hash, com staging/quarentena e relatório de itens incompletos.

### Importação e pedagogia

- O parser aceitará um bloco por vez e nunca será executado como prova antes da revisão dos itens e do match do gabarito.
- Questões com imagem/tabela/charge/fórmula ausente ficam `importacao_pendente`.
- O caderno de erros só nasce de tentativas reais; revisão inicial pede nova resposta antes de expor o gabarito.
- Intervalos iniciais: 1/3/7/15/30 dias, com histórico e critérios de domínio em dias diferentes e, quando houver, questões distintas do mesmo conceito.

## Design

### Alternativas consideradas

- **Swiss editorial de estudo** — 0,07: precisão tipográfica, linhas, hierarquia e ritmo de leitura.
- **Quiet luxury acadêmico** — 0,05: superfícies claras, detalhes discretos e sensação de material de referência.
- **Command center sóbrio** — 0,08: densidade informacional, indicadores e navegação orientada à ação.

### Escolha: Swiss editorial de estudo

- **Movimento:** editorial suíço contemporâneo aplicado a um SaaS de preparação, com estrutura assimétrica e foco na leitura.
- **Princípios:** informação antes de decoração; hierarquia tipográfica rigorosa; estados de estudo visíveis; ações curtas e reversíveis.
- **Filosofia de cor:** branco e canvas quase branco preservam concentração; preto profundo estrutura a navegação e a leitura; vermelho energético sinaliza marca, ação e progresso; verde e âmbar ficam reservados a estados semânticos. Não há azul de destaque nem dourado.
- **Paradigma de layout:** sidebar persistente e trilho lateral de contexto, com conteúdo principal em coluna de leitura e painéis de apoio que entram conforme a tarefa; evitar centralização genérica.
- **Elementos assinatura:** marcador vertical vermelho nos módulos ativos; etiquetas editoriais de fonte/status; cartões de progresso com linha temporal de revisão e um totem abstrato de páginas apenas onde dados reais justificarem.
- **Interação:** cada ação informa o que será salvo, corrigido ou agendado; respostas nunca exibem informação que a etapa atual não autoriza.
- **Animação:** transições curtas de 150–220ms, apenas para mudança de estado, progresso e abertura de contexto; sem animações decorativas contínuas.
- **Tipografia:** Manrope/Geist para títulos e Inter/Source Sans 3 para leitura; corpo confortável de 15–17px, números tabulares para métricas e controles de fonte 18/20px quando a leitura exigir.
- **Essência:** uma mesa de estudos privada que transforma evidência de desempenho em próximos passos claros. Personalidade: rigorosa, calma, orientadora.
- **Voz:** direta, honesta e sem promessas de aprovação. Exemplos: “Continue de onde sua evidência parou.” e “Este item ainda aguarda validação da fonte.”
- **Marca:** wordmark “TJ-SP Study” acompanhado de um pequeno marcador de página formado por duas linhas verticais, sem brasão, selo ou elemento que sugira oficialidade do TJSP.
- **Cor proprietária:** vermelho TJ-SP Study `#D91F35`, usado com parcimônia em CTA, marcador de estudo e detalhes ativos.

## Estrutura de diretórios

```text
/app                    rotas, layouts, APIs e estados protegidos
/components              shell, navegação, UI e componentes de prova
/lib                     banco interno, Zod, tipos, autorização e utilitários
/server                  regras server-only, correção e importação
/database/migrations     migrations SQL versionadas do banco interno
/scripts                 importadores idempotentes e relatórios
/tests                   unitários, integração e fluxos E2E
/docs                    operação, importação, segurança e pendências
/public                  manifesto de rotas e ícones locais
```

## Marcos

- **Fase 1:** scaffold Next.js, Auth privado, RLS, design system, dashboard vazio e documentação de ambiente.
- **Fase 2:** staging/importação de texto, banco de provas, alternativas, gabaritos protegidos e quarentena.
- **Fase 3:** prova histórica mínima validada, retomada, submissão, correção oficial, resultado e testes.
- **Fase 4:** caderno de erros, revisões, flashcards, calendário e métricas.
- **Fase 5:** biblioteca, taxonomia, ordem editorial e links externos verificados.
- **Fase 6:** tutor IA/RAG, redação, limites, auditoria e cache.
- **Fase 7:** simulado TJ-SP 2026 com 70 questões e redação somente após conferência do edital oficial.

## Dados atuais e bloqueios honestos

O schema, sumários, gabaritos, blocos, transcrições, PDFs originais e professores foram recebidos e auditados. Há 580 questões candidatas, mas nenhuma está publicada: 143 permanecem em quarentena visual e 437 em revisão manual. 2013 não possui gabarito autorizado; 2012 e 2025 possuem apenas gabaritos sem caderno; 2021 V1 exige dupla conferência. A interface deve representar esses limites e nunca preencher lacunas por suposição.


## Decisão arquitetural aprovada — 2026-10-20
O Supabase deixa de ser a fonte de persistência. O projeto usa o servidor Webdev já habilitado e o banco MySQL/TiDB gerenciado internamente pelo próprio projeto, com `DATABASE_URL` server-only. Migrations idempotentes são executadas antes do processo do servidor. As APIs Next.js acessam o banco exclusivamente no backend; o gabarito oficial continua fora das respostas de catálogo e só é consultado na submissão. A migração não apaga a pasta histórica do Supabase até a validação do fluxo interno.

O primeiro corte já entregue criou `database/migrations/0001_core.sql`, `0002_staging.sql`, `lib/db.ts`, os comandos `db:migrate` e `db:import-staging`, sessão interna de Preview, diagnóstico interno e rotas de provas/questões/tentativas usando SQL parametrizado. Os arquivos recebidos e 580 candidatos foram preservados em staging; nenhum candidato foi publicado automaticamente. A publicação de questões reais continua bloqueada até a validação editorial de texto, alternativas, origem e gabarito.

## Publicação estrutural dos materiais — 2026-10-21
Foi criada a importação idempotente `pnpm db:publish-materials`. Ela conecta as seis transcrições, o arquivo de gabaritos oficiais, 580 registros de questões e o sumário das duas apostilas. O parser só marca como `importado` a questão que possui cinco alternativas extraídas, gabarito correspondente e nenhum alerta visual conhecido. Questões com charge, figura, gráfico, tabela, página raster ou extração incompleta permanecem `pendente`; 2013 fica `consultavel` sem correção. O catálogo e o fluxo de tentativa aceitam apenas `revisado`/`importado`, mantendo o gabarito exclusivamente no backend.
