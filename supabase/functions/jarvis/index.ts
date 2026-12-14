// Webhook do Telegram: recebe suas mensagens e responde como Jarvis.
// Só o dono (OWNER_TELEGRAM_ID) é atendido. Qualquer outra pessoa é ignorada.

import { db, segredoConfere } from "../_shared/db.ts";
import { digitando, enviarTelegram } from "../_shared/telegram.ts";
import { pensar } from "./cerebro.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const DONO = Deno.env.get("OWNER_TELEGRAM_ID");

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");

  // 1. Confere o segredo que o Telegram manda em toda chamada (definido no setWebhook)
  if (!segredoConfere(req.headers.get("x-telegram-bot-api-secret-token"), Deno.env.get("TELEGRAM_WEBHOOK_SECRET"))) {
    return new Response("forbidden", { status: 403 });
  }

  const update = await req.json().catch(() => null);
  const msg = update?.message;
  if (!msg?.chat?.id || !msg?.from?.id) return new Response("ok");

  const chatId = msg.chat.id;
  const remetente = String(msg.from.id);

  // 2. Configuração inicial: ainda sem dono definido, só informa o ID para você configurar
  if (!DONO) {
    await enviarTelegram(chatId, `Seu ID do Telegram é ${remetente}. Configure OWNER_TELEGRAM_ID com esse número no Supabase.`);
    return new Response("ok");
  }

  // 3. Só o dono, e só em conversa privada
  if (remetente !== DONO || msg.chat.type !== "private") return new Response("ok");

  // 4. Não processa a mesma mensagem duas vezes (o Telegram reenvia se demorar)
  const { error: duplicada } = await db.from("updates_processados").insert({ update_id: update.update_id });
  if (duplicada) return new Response("ok");

  // 5. Responde ao Telegram na hora e trabalha em segundo plano
  EdgeRuntime.waitUntil(atender(chatId, msg));
  return new Response("ok");
});

async function atender(chatId: number, msg: Record<string, unknown>) {
  try {
    const texto = typeof msg.text === "string" ? msg.text.trim() : "";

    if (!texto) {
      await enviarTelegram(chatId, msg.voice || msg.audio
        ? "Ainda não entendo áudio. Por enquanto, me escreva em texto."
        : "Por enquanto só entendo mensagens de texto.");
      return;
    }

    if (texto === "/start") {
      await enviarTelegram(chatId, "Jarvis online. Me conte um pouco sobre você: o que você faz, seus objetivos e no que quer que eu te ajude primeiro.");
      return;
    }

    if (texto === "/memorias") {
      const { data } = await db.from("memorias").select("id, categoria, conteudo").order("criado_em");
      await enviarTelegram(chatId, data?.length
        ? data.map((m) => `#${m.id} [${m.categoria}] ${m.conteudo}`).join("\n")
        : "Ainda não guardei nada sobre você.");
      return;
    }

    await digitando(chatId);
    const intervalo = setInterval(() => digitando(chatId), 4500);
    let resposta: string;
    try {
      resposta = await pensar(texto);
    } finally {
      clearInterval(intervalo);
    }

    await db.from("mensagens").insert([
      { papel: "user", conteudo: texto },
      { papel: "assistant", conteudo: resposta },
    ]);
    await enviarTelegram(chatId, resposta);
  } catch (e) {
    console.error(e);
    await enviarTelegram(chatId, "Tive um erro aqui. Tenta de novo em instantes.");
  }
}
