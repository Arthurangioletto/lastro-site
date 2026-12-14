# Jarvis — agente pessoal do Arthur

Um app web feito para o celular, que também funciona no computador. A Jarvis conversa com você, pesquisa, aprende quem você é, cria ações no seu celular e, com a sua aprovação, trabalha no seu PC. Toda semana ela revisa o próprio trabalho e propõe melhorias, que só entram em vigor se você aprovar.

## Como funciona

```
Celular / PC (navegador) ──► Site estático no Render (web/)
                                   │  login Supabase
                                   ▼
                     Supabase Edge Function "jarvis" ──► Claude API (cérebro + pesquisa web)
                                   │
                     Postgres: memórias, conversa, lembretes, ações do celular,
                               tarefas do PC, manual (versões), avaliações
                                   ▲
   Agente do PC (web/pc/agente.js) ┘  pergunta a cada 2 s se há algo aprovado para fazer
   pg_cron: lembretes (1 min) e revisão de evolução (domingo 20h)
```

## O que ela faz

| Área | O que faz |
|---|---|
| Conversa | Texto ou voz (botão de microfone), pesquisa na web com fontes, histórico. |
| Te estudar | Enquanto conhece pouco de você, faz 1–2 perguntas por conversa (objetivos, dinheiro, rotina, forças, travas) e guarda tudo em "Você". |
| Celular | Cria botões para: alarme, agenda, lembrete, ligar, WhatsApp, SMS, e-mail, rota no mapa e abrir link. Você toca e o celular faz. Nada é enviado sem você tocar. |
| PC | Lista, procura e lê arquivos sozinha (só nas pastas liberadas). Para salvar, abrir ou rodar comando, aparece um cartão **Aprovar / Recusar** no celular. Nunca apaga nada. |
| Evolução | 👍/👎 em cada resposta. Todo domingo ela analisa a semana, pesquisa, te manda um relatório e pode propor um novo "manual de trabalho". Você aprova, recusa ou volta para uma versão anterior. |

## Colocar no ar (uma vez)

1. **Chave do Claude:** crie em https://platform.claude.com, ponha créditos e um limite mensal (por exemplo, US$ 20).
2. **Segredos no Supabase** (projeto `jarvis` → Edge Functions → Secrets):
   - `ANTHROPIC_API_KEY`: a chave do passo 1.
   - `OWNER_EMAIL`: o seu e-mail (só ele consegue entrar).
   - Opcionais: `OWNER_NAME` (padrão Arthur), `JARVIS_MODEL` (padrão `claude-sonnet-5-5`), `JARVIS_LIMITE_DIA` (padrão 300 mensagens), `ALLOWED_ORIGIN` (URL do site no Render).
3. **Site no Render:** New → Blueprint → escolha este repositório. O `render.yaml` cria o site estático com os cabeçalhos de segurança.
4. **Supabase Auth** (Authentication → URL Configuration): coloque a URL do Render em *Site URL*.
5. Abra o site, toque em **Criar minha conta**, confirme pelo e-mail e entre. Depois, em Authentication → Providers → Email, **desligue novos cadastros**.
6. **Instalar no celular:**
   - iPhone: Safari → Compartilhar → Adicionar à Tela de Início.
   - Android: Chrome → ⋮ → Instalar app.

Os códigos internos (rotinas automáticas e agente do PC) são gerados no cofre do banco. Ninguém precisa digitá-los.

## Conectar o PC

No app, abra a aba **Você → Conectar o PC** e siga os passos: instalar o Node.js, baixar `agente.js` e `iniciar-windows.bat`, dar dois cliques e colar o código. O agente pergunta quais pastas liberar e grava tudo em `config.json`.

## iPhone: atalho "Jarvis" (alarmes e lembretes)

O iPhone não deixa sites criarem alarmes. Por isso, o botão "Adicionar no iPhone" chama um atalho que você cria uma única vez no app **Atalhos**, com o nome **Jarvis**:

1. Receber **texto** como entrada → **Obter dicionário** da entrada.
2. **Se** `tipo` é `alarme` → **Criar alarme** com a hora de `inicio` e o rótulo de `titulo`.
3. **Se** `tipo` é `lembrete` → **Adicionar novo lembrete** `titulo` com alerta em `inicio`.
4. **Se** `tipo` é `evento` → **Adicionar novo evento** `titulo` de `inicio` a `fim`.

No Android, o alarme abre direto no app Relógio, e agenda e lembrete vão pelo Google Agenda.

## Limites atuais (honestos)

- Os lembretes da Jarvis aparecem na conversa. Para tocar no celular, peça um **alarme** ou um **evento**: esses usam o despertador e a agenda do próprio aparelho.
- Responder e-mails sozinha (Gmail) ainda não existe. Hoje ela prepara o rascunho e você toca em enviar. A integração com o Gmail fica para a próxima versão, com aprovação de cada envio.
- Nenhum site consegue controlar o celular livremente. A Jarvis prepara a ação, e o celular executa quando você toca.

## Segurança

- Só o `OWNER_EMAIL`, com e-mail confirmado, acessa a API. As tabelas têm RLS ligado e nenhuma política pública.
- O site não tem nenhuma chave secreta: só a chave pública de login.
- Cabeçalhos no Render: CSP restritiva, `nosniff`, `frame-ancestors 'none'` e Referrer-Policy.
- O agente do PC fica preso às pastas liberadas (inclusive contra atalhos e `../`), guarda backup antes de sobrescrever e bloqueia comandos de apagar ou formatar mesmo se forem aprovados.
- Limite de mensagens: 15 por minuto e 300 por dia.
