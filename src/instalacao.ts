/**
 * Instalação pelo navegador, para quem usou o botão do Cloudflare e não tem PC.
 *
 * A pessoa abre o endereço do Worker e cola o token. Quem tem o token já controla
 * o bot, então ele serve de prova de que é o dono. A página liga o bot ao Telegram
 * e devolve um link de uso único; quem o abre vira o dono.
 *
 * Com DONO_ID nos secrets (instalação pelo PC), nada disto fica ativo.
 */
import { aplicarPerfil } from "./perfil.ts";
import { ATUALIZACOES } from "./webhook.ts";
import { escapar } from "./telegram.ts";

const CODIGO_EXPIRA_S = 3600;
const FORMATO_TOKEN = /^\d+:[\w-]{30,}$/;

const hex = (b: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(b)].map((n) => n.toString(16).padStart(2, "0")).join("");
const agoraS = () => Math.floor(Date.now() / 1000);

/** Segredo do webhook calculado a partir do token, para a pessoa não ter que criar um. */
export async function segredoDoToken(token: string): Promise<string> {
  const texto = new TextEncoder();
  const chave = await crypto.subtle.importKey("raw", texto.encode(token), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", chave, texto.encode("webhook")));
}

export const lerDono = async (db: D1Database) =>
  (await db.prepare("SELECT valor FROM config WHERE chave = 'dono'").first<{ valor: string }>())?.valor;

/** `/start <código>` vindo do link da página: torna a pessoa dona do bot. */
export async function reivindicar(texto: string, id: number, db: D1Database): Promise<boolean> {
  const codigo = texto.match(/^\/start\s+([0-9a-f]{32})$/)?.[1];
  if (!codigo) return false;
  // Apagar e conferir em um só comando impede usar o mesmo código duas vezes.
  const usado = await db
    .prepare("DELETE FROM config WHERE chave = 'codigo' AND valor = ?1 AND em > ?2 RETURNING chave")
    .bind(codigo, agoraS() - CODIGO_EXPIRA_S)
    .first();
  if (!usado) return false;
  await db.batch([
    // O produto de exemplo da migração não interessa a quem está instalando.
    db.prepare("DELETE FROM buscas WHERE NOT EXISTS (SELECT 1 FROM config WHERE chave = 'dono')"),
    db.prepare("INSERT OR REPLACE INTO config (chave, valor, em) VALUES ('dono', ?1, ?2)").bind(String(id), agoraS()),
  ]);
  return true;
}

export const BOAS_VINDAS =
  "<b>Pronto, este bot é seu</b>\nSó respondo a você.\n\nMande /buscar para acompanhar um produto.\n\n" +
  "As leituras dos canais podem levar até 15 minutos para começar. Confira com /status.";

function pagina(conteudo: string, status = 200): Response {
  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Ligar o bot</title>
<style>
:root { color-scheme: light dark; }
body { font: 1.0625rem/1.5 system-ui, sans-serif; max-width: 26rem; margin: 0 auto; padding: 2.5rem 1.25rem; }
h1 { font-size: 1.5rem; line-height: 1.25; margin: 0 0 .75rem; }
label { display: block; font-weight: 600; margin: 1.5rem 0 .375rem; }
input, button, .botao { font: inherit; box-sizing: border-box; width: 100%; padding: .8rem; border-radius: .5rem; }
input { border: 1px solid #888; }
button, .botao { display: block; margin-top: 1rem; border: 0; background: #1769aa; color: #fff; font-weight: 600; text-align: center; text-decoration: none; cursor: pointer; }
.erro { border-left: 4px solid #c62828; padding-left: .75rem; }
code { overflow-wrap: anywhere; }
</style>
</head>
<body>
${conteudo}
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    },
  });
}

const formulario = (erro = "") =>
  pagina(
    `<h1>Ligar o bot ao Telegram</h1>
<p>Cole de novo o token que o @BotFather deu. Ele prova que o bot é seu.</p>
${erro && `<p class="erro" role="alert">${erro}</p>`}
<form method="post" action="/instalar">
<label for="token">Token do bot</label>
<input id="token" name="token" type="password" autocomplete="off" required>
<button>Ligar o bot</button>
</form>`,
    erro ? 400 : 200,
  );

const TROCAR_TOKEN =
  "No painel do Cloudflare, abra este Worker, entre em Settings, depois em Variables and Secrets, e troque o TELEGRAM_TOKEN.";

async function api<T>(token: string, metodo: string, corpo: object = {}): Promise<T | null> {
  const r = await fetch(`https://api.telegram.org/bot${token}/${metodo}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(15_000),
  });
  const j = await r.json<{ ok: boolean; result: T; description?: string }>();
  if (!j.ok) console.error(`Telegram recusou ${metodo}: ${j.description}`);
  return j.ok ? j.result : null;
}

async function ligar(req: Request, token: string, db: D1Database): Promise<Response> {
  const enviado = String((await req.formData()).get("token") ?? "").trim();
  if (!enviado || (await segredoDoToken(enviado)) !== (await segredoDoToken(token))) {
    return formulario("Este token é diferente do que foi colado na instalação. Copie de novo do @BotFather.");
  }

  const bot = await api<{ username: string }>(token, "getMe");
  if (!bot) return formulario(`O Telegram não aceitou o token. ${TROCAR_TOKEN}`);

  // Antes do webhook: uma falha no banco não pode deixar o bot ligado pela metade.
  const codigo = hex(crypto.getRandomValues(new Uint8Array(16)));
  await db.prepare("INSERT OR REPLACE INTO config (chave, valor, em) VALUES ('codigo', ?1, ?2)").bind(codigo, agoraS()).run();

  const ligado = await api(token, "setWebhook", {
    url: `${new URL(req.url).origin}/`,
    secret_token: await segredoDoToken(token),
    allowed_updates: ATUALIZACOES,
    drop_pending_updates: true,
  });
  if (!ligado) return formulario("O Telegram não aceitou a ligação. Tente de novo em um minuto.");

  // Carregada só aqui, para não pesar nas leituras.
  const foto = await import("../assets/perfil.jpg").then((m) => m.default, () => null);
  const falhas = await aplicarPerfil(token, foto);
  if (falhas.length) console.warn("Perfil incompleto:", falhas.join(", "));

  const usuario = escapar(bot.username);
  return pagina(`<h1>Falta só um toque</h1>
<p>Abra o bot e toque em <b>Iniciar</b>. A partir daí, ele só responde a você.</p>
<a class="botao" href="https://t.me/${usuario}?start=${codigo}">Abrir @${usuario}</a>
<p>Se não abrir, mande esta mensagem para o bot:<br><code>/start ${codigo}</code></p>
<p>O link vale por 1 hora e só funciona uma vez. Não o compartilhe.</p>`);
}

/** Página de instalação; null se o pedido não for para ela. */
export async function paginaDeInstalacao(req: Request, token: string | undefined, db: D1Database): Promise<Response | null> {
  const { pathname } = new URL(req.url);
  const abrir = req.method === "GET" && (pathname === "/" || pathname === "/instalar");
  const enviar = req.method === "POST" && pathname === "/instalar";
  if (!abrir && !enviar) return null;
  if (!token || !FORMATO_TOKEN.test(token)) {
    return pagina(`<h1>Falta o token do bot</h1><p>O token não foi colado na instalação, ou está incompleto.</p><p>${TROCAR_TOKEN} Depois, abra esta página de novo.</p>`, 400);
  }
  if (abrir) return formulario();
  try {
    return await ligar(req, token, db);
  } catch (e) {
    console.error("Falha na instalação:", e instanceof Error ? e.message : e);
    return formulario("Algo deu errado. Tente de novo em um minuto.");
  }
}
