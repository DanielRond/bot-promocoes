/** Envia texto puro: sem formatação, o conteúdo dos canais não precisa de escape. */
export async function enviar(token: string, chat: string, texto: string): Promise<void> {
  const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text: texto, link_preview_options: { is_disabled: true } }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`Telegram respondeu HTTP ${r.status}`);
}
