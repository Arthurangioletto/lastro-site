create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Segredos gerados aqui dentro (ninguém precisa digitar)
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'jarvis_cron', 'Chamada das rotinas automáticas');
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'jarvis_agente', 'Token do agente do PC');

-- Só as funções do servidor (service_role) leem esses dois segredos
create or replace function public.segredo_jarvis(nome text)
returns text language sql security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets
  where name = nome and nome in ('jarvis_cron', 'jarvis_agente');
$$;
revoke all on function public.segredo_jarvis(text) from public, anon, authenticated;
grant execute on function public.segredo_jarvis(text) to service_role;

-- Lembretes: a cada minuto
select cron.schedule('jarvis-lembretes', '* * * * *', $$
  select net.http_post(
    url := 'https://tzwrfzgtndarwqbssgtv.supabase.co/functions/v1/jarvis-lembretes',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'jarvis_cron')),
    body := '{}'::jsonb);
$$);

-- Revisão de evolução: domingo 23h UTC = domingo 20h em São Paulo
select cron.schedule('jarvis-evolucao', '0 23 * * 0', $$
  select net.http_post(
    url := 'https://tzwrfzgtndarwqbssgtv.supabase.co/functions/v1/jarvis/cron/evolucao',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'jarvis_cron')),
    body := '{}'::jsonb);
$$);
