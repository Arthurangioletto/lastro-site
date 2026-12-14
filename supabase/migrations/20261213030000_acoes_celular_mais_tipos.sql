alter table public.acoes_celular drop constraint acoes_celular_tipo_check;
alter table public.acoes_celular add constraint acoes_celular_tipo_check
  check (tipo in ('alarme','evento','lembrete','ligar','whatsapp','sms','email','rota','abrir'));
alter table public.acoes_celular alter column inicio drop not null;
alter table public.acoes_celular add column destino text;
