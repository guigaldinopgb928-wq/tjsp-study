# Mapa de rotas e componentes — Entrega A

Este mapa concilia as rotas existentes com a arquitetura de informação do complemento. A Entrega A prioriza shell, login, onboarding preparado, dashboard vazio e estados honestos; as rotas sem dados continuam acessíveis apenas com estado editorial explícito.

## Rotas

| Rota | Estado atual | Entrega A | Próximo marco |
|---|---|---|---|
| `/` | existe | redirecionamento protegido | manter |
| `/login` | existe | redesenho branco/vermelho/preto e login real | recuperação de senha conforme Supabase |
| `/app` | nova | alias seguro para o painel | onboarding persistido |
| `/dashboard` | existe | dashboard vazio com métricas reais/sem dados | KPI, plano e radar conectados |
| `/biblioteca` | existe | estado de catálogo pendente | `/biblioteca/[disciplina]`, unidade e leitor |
| `/aulas` | nova | estado de links ainda não verificados | filtros e videoaulas cadastradas |
| `/mapas` | nova | estado vazio | editor React Flow persistente |
| `/flashcards` | nova | estado vazio | sessões e repetição espaçada |
| `/banco-de-questoes` | existe | estado sem questões validadas | filtros e lista server-side |
| `/questoes/[id]` | backlog | — | treino e correção pós-resposta |
| `/simulados` | existe | separação histórico/modelo 2026 | tentativa, autosave e resultado |
| `/provas/tentativa/[id]` | backlog | — | prova focada e finalização idempotente |
| `/caderno-de-erros` | existe | estado vazio | fila, revisão e domínio por dias diferentes |
| `/erros/revisar` | backlog | — | revisão espaçada real |
| `/radar` | existe | estado sem base categorizada | incidência n/N e lacunas pessoais |
| `/desempenho` | nova | estado sem tentativas | agregados reais e exportação |
| `/redacao` | existe | catálogo vazio | editor, versões e feedback estimado |
| `/plano` | nova | estado sem disponibilidade | onboarding, tarefas e calendário |
| `/tutor` | nova | estado sem fontes/contexto | tutor backend-only com fontes |
| `/configuracoes` | existe | aparência e privacidade | preferências persistidas |
| `/admin/importacoes` | nova | auditoria privada | revisão de lote e aprovação server-side |

## Componentes

**Já existentes e reutilizados:** `AppShell`, layout protegido, `PendingModuleState`, `ConfigurationState`, `ForbiddenState`, `ModulePage`, cliente Supabase browser/server, dashboard de estado vazio, healthcheck e manifesto de rotas.

**Criados/ajustados na Entrega A:** `SidebarNav` integrado ao shell, `Topbar` com busca/tema/revisões em estado honesto, navegação mobile e bottom navigation, `PageHeader`, `MetricCard`, `EmptyState`, `DataStatus`, `KnowledgeTotem` com fallback estático leve, `SkipLink` e tokens semânticos de cor.

**Reservados para Entrega B em diante:** `QuestionStem`, `AnswerChoice`, `ExamQuestionGrid`, `ExamFinishDialog`, `ResultSummary`, `ErrorReviewCard`, `SpacedReviewScheduler`, `FlashcardDeck`, `MindMapCanvas`, `EssayEditor`, `TutorSourceCard`, `ResponsiveChart` e os serviços tipados descritos no prompt.

## Dados e limites editoriais

O shell não cria questões, leis, gabaritos, aulas ou métricas fictícias. O staging contém 580 candidatos, mas nenhum está publicado: 143 itens estão em quarentena visual e 437 aguardam revisão. A correção continua bloqueada até a validação correspondente no Supabase.
