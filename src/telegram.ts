export interface Botao {
  text: string;
  url?: string;
  copy_text?: { text: string };
  /** Tratado em src/botoes.ts. Até 64 bytes. */
  callback_data?: string;
  style?: "primary" | "success" | "danger";
}

export interface Mensagem {
  /** HTML do Telegram. Texto de terceiros precisa passar por `escapar`. */
  html: string;
  /** Linhas de botões. */
  botoes?: Botao[][];
  /** Link cuja prévia (com foto) aparece acima do texto. */
  previa?: string;
}

export const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Canal sem @ (que o Telegram transformaria em link para o canal) e link claro para o post. */
export const linkDoPost = (canal: string, post: number) =>
  `${escapar(canal)} - <a href="https://t.me/${canal}/${post}">Ver post</a>`;

const semHtml = (s: string) =>
  s.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function chamar(token: string, corpo: object): Promise<Response> {
  return fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(10_000),
  });
}

/** Tira o "carregando" do botão. Se falhar, só o efeito visual se perde. */
export async function confirmarToque(token: string, id: string): Promise<void> {
  await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ callback_query_id: id }),
    signal: AbortSignal.timeout(10_000),
  }).catch((e) => console.warn("Toque não confirmado:", e));
}

export async function enviar(token: string, chat: string, m: Mensagem): Promise<void> {
  let r = await chamar(token, {
    chat_id: chat,
    text: m.html,
    parse_mode: "HTML",
    link_preview_options: m.previa
      ? { url: m.previa, prefer_large_media: true, show_above_text: true }
      : { is_disabled: true },
    ...(m.botoes?.length && { reply_markup: { inline_keyboard: m.botoes } }),
  });
  if (r.status === 400) {
    // Um link ou formato recusado não pode travar o canal: manda o essencial em texto puro.
    console.warn("Mensagem recusada, enviando texto puro:", await r.text());
    const links = (m.botoes ?? []).flat().flatMap((b) => (b.url ? [`${b.text}: ${b.url}`] : []));
    r = await chamar(token, { chat_id: chat, text: [semHtml(m.html), ...links].join("\n") });
  }
  if (!r.ok) throw new Error(`Telegram respondeu HTTP ${r.status}`);
}
