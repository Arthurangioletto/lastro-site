# Jarvis — assistente pessoal

Assistente particular no Telegram, com cérebro no Claude e memória no Supabase.

**O que a versão 1 faz**

- Conversa com você pelo Telegram e responde só a você.
- Aprende sobre você aos poucos (objetivos, finanças, rotina, preferências) e usa isso em todas as respostas.
- Pesquisa na web quando precisa de informação atual.
- Agenda e envia lembretes.
- Comandos: `/start` e `/memorias` (mostra tudo que ela sabe sobre você).

**Arquitetura**

```
Telegram ──► Edge Function "jarvis" ──► Claude API (cérebro + pesquisa web)
                     │
                     ▼
              Postgres (Supabase): memorias, mensagens, lembretes
                     ▲
pg_cron (1 min) ──► Edge Function "jarvis-lembretes" ──► Telegram
```

Tudo roda dentro do Supabase. Não precisa de servidor.

## Configuração (uma vez, cerca de 20 minutos)

### 1. Criar o bot no Telegram

1. No Telegram, fale com **@BotFather** e mande `/newbot`.
2. Escolha um nome e um usuário para o bot.
3. Guarde o **token** que ele te dá. Não mande esse token em nenhum chat.

### 2. Chave da API do Claude

Crie uma chave em https://platform.claude.com (Settings → API Keys) e coloque créditos. Defina um limite de gasto mensal (por exemplo, US$ 20) nas configurações de cobrança.

### 3. Banco de dados

Rode `supabase/migrations/20261213000000_jarvis.sql` no SQL Editor do Supabase (ou `supabase db push`).

### 4. Segredos das funções

No painel do Supabase: **Edge Functions → Secrets**. Adicione:

| Nome | Valor |
|---|---|
| `TELEGRAM_BOT_TOKEN` | token do BotFather |
| `ANTHROPIC_API_KEY` | sua chave do Claude |
| `TELEGRAM_WEBHOOK_SECRET` | uma senha longa e aleatória (só letras, números, `_` e `-`) |
| `CRON_SECRET` | outra senha longa e aleatória |
| `OWNER_NAME` | seu nome |
| `OWNER_TELEGRAM_ID` | deixe para o passo 7 |
| `JARVIS_MODEL` | opcional; padrão `claude-sonnet-5-5` |

Para gerar senhas: `openssl rand -hex 32`.

### 5. Publicar as funções

```bash
supabase link --project-ref SEU_PROJECT_REF
supabase functions deploy jarvis
supabase functions deploy jarvis-lembretes
```

### 6. Ligar o Telegram à função

Abra no navegador (troque os valores):

```
https://api.telegram.org/botSEU_TOKEN/setWebhook?url=https://SEU_PROJECT_REF.supabase.co/functions/v1/jarvis&secret_token=SEU_TELEGRAM_WEBHOOK_SECRET&allowed_updates=["message"]
```

### 7. Travar a Jarvis só para você

1. Mande qualquer mensagem para o seu bot. Ele responde com o seu ID do Telegram.
2. Coloque esse número no segredo `OWNER_TELEGRAM_ID`.
3. A partir daí, ela ignora qualquer outra pessoa.

### 8. Lembretes (pg_cron)

Em **Database → Extensions**, ative `pg_cron` e `pg_net`. Depois rode no SQL Editor:

```sql
select cron.schedule(
  'jarvis-lembretes',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://SEU_PROJECT_REF.supabase.co/functions/v1/jarvis-lembretes',
    headers := jsonb_build_object('x-cron-secret', 'SEU_CRON_SECRET', 'Content-Type', 'application/json'),
    body := '{}'::jsonb
  );
  $$
);
```

## Segurança

- Só o seu ID do Telegram é atendido, e só em conversa privada.
- O webhook e o cron exigem segredos. Sem eles, a função responde 403.
- As tabelas têm RLS ligado e nenhuma política, então só as funções acessam os dados.
- Ela não tem nenhuma ferramenta que gaste dinheiro, envie mensagens a terceiros ou mexa em contas.
- Textos de sites pesquisados são tratados como informação, não como ordens.

## Próximas versões

1. Áudio: transcrever mensagens de voz.
2. Resumo diário automático de manhã.
3. Google Agenda e Gmail, com aprovação antes de enviar qualquer coisa.
4. Busca por significado nas memórias (pgvector), quando elas passarem de algumas centenas.
5. Ações sensíveis com botão "Aprovar / Recusar" no Telegram.
