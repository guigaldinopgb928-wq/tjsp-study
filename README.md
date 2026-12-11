# TJ-SP Study: plataforma de estudo para o concurso do Tribunal de Justiça de SP

Aplicação web de uso pessoal para preparar o concurso do TJ-SP: banco de questões das provas anteriores, simulados cronometrados, caderno de erros, flashcards com revisão espaçada e um tutor de IA que explica a partir do próprio material de estudo.

> Os PDFs das apostilas, as provas e as questões transcritas **não estão neste repositório**, por direitos autorais. O código espera esses arquivos numa pasta privada (`data/private`), fora do que é servido ao navegador.

## O problema

Quem estuda para concurso junta apostilas em PDF, provas antigas e anotações espalhadas, e não sabe com clareza em que matéria está errando mais. As plataformas prontas são genéricas e não usam o material que a pessoa já tem.

## O que a aplicação faz

| Área | Funcionalidades |
| --- | --- |
| Diagnóstico e plano | Diagnóstico inicial, plano de estudos e contagem regressiva até a prova |
| Prática | Banco de questões com filtros, prática aleatória, simulados com tempo e página de resultados |
| Revisão | Caderno de erros, flashcards com agenda de revisão espaçada e jogos de memória |
| Conteúdo | Aulas, biblioteca de materiais, mapas mentais e radar dos temas que a banca (Vunesp) cobra nas provas |
| IA | Tutor que responde com base nos materiais indexados e correção de redação com devolutiva |
| Acompanhamento | Painel de desempenho por matéria e tempo de estudo |
| Administração | Importação e validação de materiais e questões |

## Segurança e confiabilidade

- **Gabarito só no servidor:** o navegador recebe apenas as alternativas e as respostas do usuário; a correção acontece no backend.
- **Acesso privado:** um único usuário autorizado, com senha guardada só como hash com salt (`npm run auth:password`).
- **Proteção contra requisições de outros sites:** o middleware recusa requisições que alteram dados quando a origem não é a da aplicação.
- **Orçamento de IA:** limite diário de gasto em dólares, com reserva antes de cada chamada; a IA pode ser desligada por variável.
- **Importação com etapa de revisão:** questões com figura, tabela ou fórmula faltando ficam bloqueadas, em vez de publicadas incompletas.
- **Materiais privados fora de `public/`**, entregues só por rota autenticada.

## Stack

Next.js 15 (App Router) · React 19 · TypeScript estrito · Tailwind CSS 4 · Zod · MySQL/TiDB (`mysql2`) com 25 migrações · API da OpenAI no servidor · Vercel Blob para os arquivos privados em produção · Docker

## Testes

24 arquivos de teste com `node --test`, cobrindo fluxo de simulado, orçamento e provedor de IA, extração de apostilas, revisão espaçada, política de arquivos privados, listagem e feedback de questões e o contrato de segurança das rotas.

## Como rodar

```bash
corepack enable
pnpm install --frozen-lockfile
cp .env.example .env.local     # DATABASE_URL, APP_ORIGIN, OPENAI_API_KEY...
npm run auth:password          # define a senha de acesso (grava só o hash)
npm run db:migrate
npm run dev
npm test
```

O passo a passo completo, inclusive a importação dos materiais e a publicação na Vercel com TiDB, está em [docs/setup.md](docs/setup.md). O plano técnico e de produto está em [plan.md](plan.md).

## Estrutura

```
app/(app)/       Páginas da plataforma (simulados, tutor, flashcards, redação...)
app/api/         Rotas da API
lib/server/      Regras de negócio: correção, tutor, orçamento de IA, revisão espaçada
database/        Migrações MySQL
scripts/         Importação e auditoria de materiais e questões
tests/           Testes automatizados
docs/            Instalação, auditorias e decisões
```
