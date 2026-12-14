select vault.create_secret('arthurangioletto@gmail.com', 'jarvis_dono', 'E-mail do dono da Jarvis');

create or replace function public.segredo_jarvis(nome text)
returns text language sql security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets
  where name = nome and nome in ('jarvis_cron', 'jarvis_agente', 'jarvis_dono', 'anthropic_key');
$$;
revoke all on function public.segredo_jarvis(text) from public, anon, authenticated;
grant execute on function public.segredo_jarvis(text) to service_role;

-- Guarda (ou troca) a chave do Claude no cofre
create or replace function public.salvar_chave_anthropic(valor text)
returns void language plpgsql security definer set search_path = '' as $$
declare existente uuid;
begin
  if valor is null or valor !~ '^sk-ant-[A-Za-z0-9_-]{20,}$' then
    raise exception 'chave inválida';
  end if;
  select id into existente from vault.secrets where name = 'anthropic_key';
  if existente is null then
    perform vault.create_secret(valor, 'anthropic_key', 'Chave da API do Claude');
  else
    perform vault.update_secret(existente, valor);
  end if;
end;
$$;
revoke all on function public.salvar_chave_anthropic(text) from public, anon, authenticated;
grant execute on function public.salvar_chave_anthropic(text) to service_role;
