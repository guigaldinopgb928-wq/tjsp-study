-- TJ-SP Study | Esquema inicial PostgreSQL/Supabase (MVP privado)
-- 2026-10-19. Executar em Supabase SQL Editor após revisar o projeto.
-- Nunca colocar service_role nem chave OpenAI no frontend.
-- As tabelas de gabarito não têm políticas SELECT para usuários comuns.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text, created_at timestamptz not null default now()
);
create table if not exists public.disciplines (
 id uuid primary key default gen_random_uuid(), slug text unique not null,
 name text not null, exam_block integer check (exam_block between 1 and 3),
 display_order integer not null default 0, active boolean not null default true
);
create table if not exists public.topics (
 id uuid primary key default gen_random_uuid(), discipline_id uuid not null references public.disciplines(id),
 parent_id uuid references public.topics(id), name text not null, slug text not null,
 display_order integer not null default 0, edital_2026 boolean not null default false,
 edital_excerpt text, source_reference text, unique(discipline_id,slug)
);
create table if not exists public.source_documents (
 id uuid primary key default gen_random_uuid(), title text not null,
 source_type text not null check (source_type in ('edital','apostila','prova','gabarito','lei','video','outro')),
 source_year integer, source_url text, source_filename text, edition text,
 license_type text not null default 'uso_privado', verified_at timestamptz,
 created_at timestamptz not null default now()
);
create table if not exists public.content_units (
 id uuid primary key default gen_random_uuid(), topic_id uuid not null references public.topics(id),
 document_id uuid references public.source_documents(id), title text not null,
 body_markdown text not null default '', page_start integer, page_end integer,
 level text not null default 'base' check (level in ('base','intermediario','avancado','revisao')),
 editorial_status text not null default 'pendente' check (editorial_status in ('pendente','revisado','atualizacao_necessaria')),
 last_reviewed_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists public.legal_references (
 id uuid primary key default gen_random_uuid(), topic_id uuid references public.topics(id),
 norm_title text not null, jurisdiction text, article text, official_url text,
 source_updated_at date, source_checked_at timestamptz,
 body_excerpt text, validity_status text not null default 'nao_verificado'
);
create table if not exists public.exam_books (
 id uuid primary key default gen_random_uuid(), year integer not null,
 exam_code text, exam_name text not null default 'TJ-SP Escrevente',
 booklet_version integer, question_count integer not null check (question_count between 1 and 200),
 source_document_id uuid references public.source_documents(id),
 answer_document_id uuid references public.source_documents(id),
 ingestion_status text not null default 'bruto' check (ingestion_status in ('bruto','em_validacao','validado')),
 answer_match_status text not null default 'nao_verificado' check (answer_match_status in ('nao_verificado','compatibilidade_inicial','dupla_conferencia')),
 unique (year,booklet_version,exam_code)
);
create table if not exists public.passages (
 id uuid primary key default gen_random_uuid(), exam_id uuid not null references public.exam_books(id) on delete cascade,
 title text, body text not null default '', page_number integer,
 visual_required boolean not null default false, visual_description text,
 status text not null default 'pendente' check(status in ('pendente','revisado','imagem_ausente'))
);
create table if not exists public.questions (
 id uuid primary key default gen_random_uuid(), exam_id uuid not null references public.exam_books(id) on delete cascade,
 question_number integer not null check(question_number>0), topic_id uuid references public.topics(id),
 passage_id uuid references public.passages(id), stem text not null,
 source_page_number integer, source_column text,
 image_required boolean not null default false,
 ingestion_status text not null default 'pendente' check (ingestion_status in ('pendente','revisado','incompleto','bloqueado')),
 difficulty text check (difficulty in ('facil','medio','dificil') or difficulty is null),
 created_at timestamptz not null default now(), unique (exam_id,question_number)
);
create table if not exists public.question_options (
 id uuid primary key default gen_random_uuid(), question_id uuid not null references public.questions(id) on delete cascade,
 option_letter char(1) not null check(option_letter in ('A','B','C','D','E')),
 option_text text not null, unique (question_id,option_letter)
);
-- SEGREDO DO GABARITO: esta tabela não é legível pelo frontend.
create table if not exists public.answer_keys (
 question_id uuid primary key references public.questions(id) on delete cascade,
 correct_letter char(1) not null check(correct_letter in ('A','B','C','D','E')),
 source_document_id uuid references public.source_documents(id),
 is_official boolean not null default true,
 checked_twice boolean not null default false,
 checked_at timestamptz, amended boolean not null default false
);
-- SEGREDO DE COMENTÁRIOS: servidor libera apenas depois da resposta.
create table if not exists public.question_explanations (
 question_id uuid primary key references public.questions(id) on delete cascade,
 explanation_md text not null, option_analysis jsonb not null default '{}'::jsonb,
 legal_basis text, cited_content_unit_ids uuid[] not null default '{}'::uuid[],
 explanation_status text not null default 'rascunho' check(explanation_status in ('rascunho','revisado','desatualizado')),
 ai_model text, reviewed_at timestamptz
);
create table if not exists public.attempts (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 exam_id uuid references public.exam_books(id), mode text not null check(mode in ('prova_original','simulado_2026','lista','revisao')),
 status text not null default 'em_andamento' check(status in ('em_andamento','enviado','corrigido','cancelado')),
 started_at timestamptz not null default now(), submitted_at timestamptz,
 duration_seconds integer check (duration_seconds>=0), question_count integer not null default 0,
 correct_count integer, wrong_count integer, blank_count integer,
 score_numeric numeric(7,3), score_portuguese numeric(7,3), score_law numeric(7,3),
 eligible_thresholds boolean, details jsonb not null default '{}'::jsonb
);
create table if not exists public.attempt_answers (
 id uuid primary key default gen_random_uuid(), attempt_id uuid not null references public.attempts(id) on delete cascade,
 question_id uuid not null references public.questions(id), selected_letter char(1) check (selected_letter in ('A','B','C','D','E') or selected_letter is null),
 is_correct boolean, response_seconds integer,
 submitted_at timestamptz not null default now(), unique (attempt_id,question_id)
);
create table if not exists public.error_queue (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 question_id uuid not null references public.questions(id), topic_id uuid references public.topics(id),
 first_wrong_at timestamptz not null default now(), last_reviewed_at timestamptz,
 next_review_at timestamptz not null default now(), interval_days integer not null default 1,
 ease_factor numeric(5,2) not null default 2.50,
 consecutive_correct integer not null default 0,
 times_wrong integer not null default 1, times_right_in_review integer not null default 0,
 status text not null default 'pendente' check(status in ('pendente','aprendendo','dominado','arquivado')),
 unique(user_id,question_id)
);
create table if not exists public.review_events (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 queue_id uuid not null references public.error_queue(id) on delete cascade,
 question_id uuid not null references public.questions(id),
 is_correct boolean not null, confidence smallint check(confidence between 1 and 5),
 duration_seconds integer, reviewed_at timestamptz not null default now(),
 interval_days_after integer, notes text
);
create table if not exists public.flashcards (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 topic_id uuid references public.topics(id), front_md text not null, back_md text not null,
 source_question_id uuid references public.questions(id), source_unit_id uuid references public.content_units(id),
 next_review_at timestamptz not null default now(), interval_days integer not null default 1,
 ease_factor numeric(5,2) not null default 2.50, repetitions integer not null default 0,
 created_at timestamptz not null default now()
);
create table if not exists public.flashcard_reviews (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 flashcard_id uuid not null references public.flashcards(id) on delete cascade,
 grade smallint not null check(grade between 0 and 5), reviewed_at timestamptz not null default now()
);
create table if not exists public.mind_maps (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 topic_id uuid references public.topics(id), title text not null,
 nodes jsonb not null default '[]'::jsonb, edges jsonb not null default '[]'::jsonb,
 mermaid_source text, verified boolean not null default false,
 created_at timestamptz not null default now()
);
create table if not exists public.teacher_resources (
 id uuid primary key default gen_random_uuid(), discipline_id uuid references public.disciplines(id),
 topic_id uuid references public.topics(id), professor text not null,
 title text not null, url text, free_access boolean not null default true,
 verification_status text not null default 'nao_verificado', recommended_order integer not null default 0
);
create table if not exists public.study_tasks (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 topic_id uuid references public.topics(id), title text not null,
 task_type text not null check(task_type in ('teoria','lei_seca','video','questoes','revisao','simulado','redacao')),
 planned_for date, estimated_minutes integer,
 status text not null default 'pendente' check(status in ('pendente','fazendo','concluido','adiado')),
 completed_at timestamptz
);
create table if not exists public.study_sessions (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 topic_id uuid references public.topics(id), task_id uuid references public.study_tasks(id),
 minutes_studied integer not null check(minutes_studied>=0), started_at timestamptz,
 completed_at timestamptz not null default now(), notes text
);
create table if not exists public.essays (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 prompt_title text not null, theme text, essay_text text not null,
 submitted_at timestamptz not null default now(), word_count integer,
 rubric_version text not null default 'TJSP_2026_PENDENTE_VALIDACAO'
);
create table if not exists public.essay_feedback (
 id uuid primary key default gen_random_uuid(), essay_id uuid not null references public.essays(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 feedback_json jsonb not null default '{}'::jsonb, score_estimate numeric(6,2),
 warnings text, is_official boolean not null default false,
 model_id text, generated_at timestamptz not null default now()
);
create table if not exists public.import_batches (
 id uuid primary key default gen_random_uuid(), title text not null,
 source_document_id uuid references public.source_documents(id),
 source_sha256 text, raw_text text, total_questions integer,
 imported_questions integer not null default 0, warnings jsonb not null default '[]'::jsonb,
 status text not null default 'pendente', created_at timestamptz not null default now()
);

-- Indices de consultas frequentes
create index if not exists idx_questions_exam on public.questions(exam_id, question_number);
create index if not exists idx_topics_parent on public.topics(parent_id);
create index if not exists idx_attempts_user_date on public.attempts(user_id, started_at desc);
create index if not exists idx_answers_attempt on public.attempt_answers(attempt_id);
create index if not exists idx_errors_due on public.error_queue(user_id, next_review_at) where status <> 'arquivado';
create index if not exists idx_flashcards_due on public.flashcards(user_id, next_review_at);
create index if not exists idx_tasks_user_day on public.study_tasks(user_id, planned_for);

-- RLS: ativar em todas as tabelas, inclusive catálogo, para não permitir escrita direta acidental.
do $$
declare t text;
begin
 foreach t in array array[
 'profiles','disciplines','topics','source_documents','content_units','legal_references','exam_books','passages',
 'questions','question_options','answer_keys','question_explanations','attempts','attempt_answers',
 'error_queue','review_events','flashcards','flashcard_reviews','mind_maps','teacher_resources',
 'study_tasks','study_sessions','essays','essay_feedback','import_batches'] loop
 execute format('alter table public.%I enable row level security',t);
 end loop;
end $$;

-- Catálogo de leitura: usuário autenticado pode ler o conteúdo de estudos, mas não gabaritos/comentários antes de responder.
do $$
declare t text;
begin
 foreach t in array array['disciplines','topics','source_documents','content_units','legal_references','exam_books','passages','questions','question_options','teacher_resources'] loop
 execute format('drop policy if exists catalogo_ler on public.%I', t);
 execute format('create policy catalogo_ler on public.%I for select to authenticated using (true)',t);
 end loop;
end $$;

-- Conteúdo privado do proprietário: leitura restrita ao auth.uid().
do $$
declare t text;
begin
 foreach t in array array['profiles','attempts','error_queue','review_events','flashcards',
 'flashcard_reviews','mind_maps','study_tasks','study_sessions','essays','essay_feedback'] loop
 execute format('drop policy if exists dono_ler on public.%I',t);
 if t = 'profiles' then
  execute format('create policy dono_ler on public.%I for select to authenticated using (id = auth.uid())',t);
 else
  execute format('create policy dono_ler on public.%I for select to authenticated using (user_id = auth.uid())',t);
 end if;
 end loop;
end $$;

-- Tentativas e respostas: a autorização decorre do proprietário da tentativa.
drop policy if exists dono_ler on public.attempt_answers;
create policy dono_ler on public.attempt_answers for select to authenticated
using (exists (select 1 from public.attempts a where a.id=attempt_id and a.user_id=auth.uid()));

-- Não criar políticas de INSERT/UPDATE/DELETE em questions, answer_keys, question_explanations,
-- attempts e attempt_answers. Escritas são feitas pela Edge Function usando service_role;
-- Edge Function DEVE validar JWT + whitelist de usuário único, nunca aceitar user_id do browser como fonte confiável.
-- Para tarefas/flashcards/mapas/redaçao, permitir autoria do próprio usuário.
do $$
declare t text;
begin
 foreach t in array array['flashcards','mind_maps','study_tasks','study_sessions','essays'] loop
 execute format('drop policy if exists dono_inserir on public.%I',t);
 execute format('create policy dono_inserir on public.%I for insert to authenticated with check (user_id = auth.uid())',t);
 execute format('drop policy if exists dono_atualizar on public.%I',t);
 execute format('create policy dono_atualizar on public.%I for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())',t);
 end loop;
end $$;

-- OBSERVAÇÃO: import_batches contém texto bruto de prova e fica acessível APENAS por service_role.
-- Toda liberação de gabaritos e explicações deve acontecer após submissão, via endpoint autenticado.
-- Recusar correção automática se a prova não tiver gabarito oficial, versão confirmada,
-- cinco opções verificadas e requisitos visuais concluídos.
