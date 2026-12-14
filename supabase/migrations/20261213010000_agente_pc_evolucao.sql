-- Rodada de raciocínio pausada esperando ações no PC
create table public.rodadas (
  id          uuid primary key default gen_random_uuid(),
  mensagens   jsonb not null,             -- conversa com o Claude até o pedido de ação
  resultados  jsonb not null default '[]', -- resultados de ferramentas que já rodaram no servidor
  status      text not null default 'aguardando' check (status in ('aguardando','retomando','concluida')),
  criado_em   timestamptz not null default now()
);

-- Ações pedidas ao PC
create table public.tarefas_pc (
  id           bigint generated always as identity primary key,
  rodada_id    uuid not null references public.rodadas(id) on delete cascade,
  tool_use_id  text not null,
  acao         text not null,
  parametros   jsonb not null default '{}',
  resumo       text not null,               -- frase simples para você aprovar
  status       text not null default 'aguardando_aprovacao'
               check (status in ('aguardando_aprovacao','pendente','executando','concluida','recusada','erro')),
  resultado    text,
  criado_em    timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index tarefas_pc_status_idx on public.tarefas_pc (status);

-- Sinal de vida do PC
create table public.agente_pc (
  id          int primary key default 1 check (id = 1),
  visto_em    timestamptz,
  sistema     text,
  pastas      jsonb
);
insert into public.agente_pc (id) values (1);

-- Manual de trabalho da Jarvis: muda só com aprovação
create table public.manual_versoes (
  id          bigint generated always as identity primary key,
  conteudo    text not null,
  motivo      text not null,
  status      text not null default 'proposta' check (status in ('proposta','ativa','antiga','recusada')),
  criado_em   timestamptz not null default now()
);

-- Avaliação das respostas (👍 / 👎)
create table public.feedback (
  id           bigint generated always as identity primary key,
  mensagem_id  bigint not null references public.mensagens(id) on delete cascade,
  nota         smallint not null check (nota in (-1, 1)),
  comentario   text,
  criado_em    timestamptz not null default now(),
  unique (mensagem_id)
);

-- Mensagens agora também podem vir de lembretes e do relatório de evolução
alter table public.mensagens add column origem text not null default 'chat';

alter table public.rodadas        enable row level security;
alter table public.tarefas_pc     enable row level security;
alter table public.agente_pc      enable row level security;
alter table public.manual_versoes enable row level security;
alter table public.feedback       enable row level security;

-- Telegram não é mais usado
drop table if exists public.updates_processados;
