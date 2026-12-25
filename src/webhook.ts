import { gravarConfig } from "./config.ts";

/** O que o Telegram deve entregar ao bot. Igual em scripts/configurar-telegram.mjs. */
export const ATUALIZACOES = ["message", "callback_query"];

/** Quem instalou uma versão anterior aos botões não recebe os toques: refaz o registro uma vez. */
export async function atualizarWebhook(config: Map<string, string>, token: string, segredo: string, db: D1Database): Promise<void> {
  const versao = ATUALIZACOES.join(",");
  if (config.get("webhook") === versao) return;
  const chamar = async (metodo: string, corpo: object) => {
    const r = await fetch(`https://api.telegram.org/bot${token}/${metodo}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) throw new Error(`Telegram recusou ${metodo}: HTTP ${r.status}`);
    return (await r.json<{ result: any }>()).result;
  };
  const { url } = await chamar("getWebhookInfo", {});
  if (!url) return; // Ainda não foi ligado ao Telegram.
  await chamar("setWebhook", { url, secret_token: segredo, allowed_updates: ATUALIZACOES });
  await gravarConfig("webhook", versao, db);
}
