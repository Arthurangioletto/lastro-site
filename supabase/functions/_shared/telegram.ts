// Envio de mensagens pelo Telegram (divide textos longos em partes de até 4000 caracteres)

export async function enviarTelegram(chatId: string | number, texto: string): Promise<void> {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN não configurado");

  const partes: string[] = [];
  let resto = texto.trim() || "(sem resposta)";
  while (resto.length > 4000) {
    let corte = resto.lastIndexOf("\n", 4000);
    if (corte < 1000) corte = 4000;
    partes.push(resto.slice(0, corte));
    resto = resto.slice(corte).trimStart();
  }
  partes.push(resto);

  for (const parte of partes) {
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: parte, disable_web_page_preview: true }),
    });
    if (!resp.ok) console.error("Falha ao enviar no Telegram:", resp.status, await resp.text());
  }
}

export async function digitando(chatId: string | number): Promise<void> {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!token) return;
  await fetch(`https://api.telegram.org/bot${token}/sendChatAction`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, action: "typing" }),
  }).catch(() => {});
}
