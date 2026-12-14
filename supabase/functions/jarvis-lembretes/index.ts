// Chamada a cada minuto pelo pg_cron: envia os lembretes que venceram.

import { db, segredoConfere } from "../_shared/db.ts";
import { enviarTelegram } from "../_shared/telegram.ts";

Deno.serve(async (req) => {
  if (!segredoConfere(req.headers.get("x-cron-secret"), Deno.env.get("CRON_SECRET"))) {
    return new Response("forbidden", { status: 403 });
  }

  const dono = Deno.env.get("OWNER_TELEGRAM_ID");
  if (!dono) return new Response("sem dono", { status: 500 });

  const { data: vencidos, error } = await db
    .from("lembretes")
    .select("id, texto")
    .eq("enviado", false)
    .lte("quando", new Date().toISOString())
    .order("quando")
    .limit(20);
  if (error) return new Response(error.message, { status: 500 });

  for (const l of vencidos ?? []) {
    // Marca como enviado antes de enviar, para nunca mandar duas vezes
    const { data: marcado } = await db
      .from("lembretes")
      .update({ enviado: true })
      .eq("id", l.id)
      .eq("enviado", false)
      .select("id");
    if (marcado?.length) await enviarTelegram(dono, `⏰ Lembrete: ${l.texto}`);
  }

  return new Response(JSON.stringify({ enviados: vencidos?.length ?? 0 }), {
    headers: { "Content-Type": "application/json" },
  });
});
