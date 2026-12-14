-- Ações para o celular (alarme, evento na agenda, lembrete): viram um botão no app
create table public.acoes_celular (
  id          bigint generated always as identity primary key,
  tipo        text not null check (tipo in ('alarme','evento','lembrete')),
  titulo      text not null,
  inicio      timestamptz not null,
  fim         timestamptz,
  notas       text,
  feito       boolean not null default false,
  criado_em   timestamptz not null default now()
);
alter table public.acoes_celular enable row level security;
