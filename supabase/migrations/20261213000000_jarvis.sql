-- Jarvis: assistente pessoal
-- Todas as tabelas ficam com RLS ligado e SEM políticas:
-- só as Edge Functions (com a service role key) conseguem ler e escrever.

-- O que a Jarvis sabe sobre você (perfil que cresce com o uso)
create table if not exists public.memorias (
  id          bigint generated always as identity primary key,
  categoria   text not null default 'geral',   -- ex.: objetivo, financas, preferencia, habilidade, rotina, decisao
  conteudo    text not null,
  criado_em   timestamptz not null default now()
);

-- Histórico de conversa (para dar contexto às respostas)
create table if not exists public.mensagens (
  id          bigint generated always as identity primary key,
  papel       text not null check (papel in ('user', 'assistant')),
  conteudo    text not null,
  criado_em   timestamptz not null default now()
);
create index if not exists mensagens_criado_em_idx on public.mensagens (criado_em desc);

-- Lembretes agendados
create table if not exists public.lembretes (
  id          bigint generated always as identity primary key,
  texto       text not null,
  quando      timestamptz not null,
  enviado     boolean not null default false,
  criado_em   timestamptz not null default now()
);
create index if not exists lembretes_pendentes_idx on public.lembretes (quando) where not enviado;

-- Evita processar a mesma mensagem do Telegram duas vezes
create table if not exists public.updates_processados (
  update_id   bigint primary key,
  criado_em   timestamptz not null default now()
);

alter table public.memorias            enable row level security;
alter table public.mensagens           enable row level security;
alter table public.lembretes           enable row level security;
alter table public.updates_processados enable row level security;
