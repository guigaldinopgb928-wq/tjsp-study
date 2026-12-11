-- TJ-SP Study: congelar questões de uma tentativa e controlar prazo server-side.
alter table public.attempts add column if not exists time_limit_seconds integer check (time_limit_seconds is null or time_limit_seconds >= 0);
alter table public.attempts add column if not exists deadline_at timestamptz;
alter table public.attempts add column if not exists random_seed text;
alter table public.attempts add column if not exists requested_distribution jsonb not null default '{}'::jsonb;
alter table public.attempts add column if not exists results jsonb not null default '{}'::jsonb;

create table if not exists public.attempt_items (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts(id) on delete cascade,
  question_id uuid not null references public.questions(id),
  position integer not null check (position >= 0),
  created_at timestamptz not null default now(),
  unique (attempt_id, position),
  unique (attempt_id, question_id)
);

create index if not exists idx_attempt_items_attempt on public.attempt_items(attempt_id, position);

alter table public.attempt_items enable row level security;
drop policy if exists dono_ler on public.attempt_items;
create policy dono_ler on public.attempt_items for select to authenticated
using (exists (select 1 from public.attempts a where a.id = attempt_id and a.user_id = auth.uid()));
-- Escritas de tentativas permanecem server-side, por Edge Function/service role.
