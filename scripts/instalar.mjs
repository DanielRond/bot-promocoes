#!/usr/bin/env node
// Instala o bot do zero na conta de quem roda. Pode ser rodado de novo se parar no meio.
// Uso: npm run instalar

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("../", import.meta.url));
process.chdir(raiz);
setDefaultAutoSelectFamilyAttemptTimeout(5_000);

const BANCO = "bot-promocoes";
const TOKEN = /^TELEGRAM_TOKEN\s*=\s*["']?(\d+:[\w-]+)["']?\s*$/m;
const terminal = createInterface({ input: process.stdin, output: process.stdout });

function sair(msg) {
  console.error(`\n${msg}`);
  process.exit(1);
}
const passo = (n, titulo) => console.log(`\n[${n}/6] ${titulo}`);
const esperarEnter = (msg) => terminal.question(`${msg}\nDepois aperte Enter. `);

function rodar(comando, args, { mostrar = false } = {}) {
  const r = spawnSync(comando, args, {
    encoding: "utf8",
    stdio: mostrar ? "inherit" : ["ignore", "pipe", "pipe"],
    shell: noWindows,
    env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
  });
  return { ok: r.status === 0, saida: `${r.stdout ?? ""}${r.stderr ?? ""}`, stdout: r.stdout ?? "" };
}
const noWindows = process.platform === "win32";
/** No Windows os argumentos passam pelo shell e precisam de aspas. */
const wrangler = (args, opcoes) =>
  rodar("npx", ["wrangler", ...args].map((a) => (noWindows && a.includes(" ") ? `"${a}"` : a)), opcoes);
const node = (args) => spawnSync(process.execPath, args, { stdio: "inherit" }).status === 0;

function exigir(r, oQue) {
  if (!r.ok) sair(`Não consegui ${oQue}. Mensagem do Cloudflare:\n\n${r.saida.trim()}`);
  return r;
}

async function buscarBot(token) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(15_000) });
    const j = await r.json();
    return j.ok ? j.result : null;
  } catch {
    return sair("Sem conexão com o Telegram. Verifique a internet e rode de novo.");
  }
}

// 1. Telegram
passo(1, "Bot do Telegram");
const vars = existsSync(".dev.vars") ? readFileSync(".dev.vars", "utf8") : "";
let token = vars.match(TOKEN)?.[1];
let bot = token && (await buscarBot(token));
if (!bot) {
  console.log("No Telegram, abra o @BotFather, mande /newbot e siga as perguntas.\nNo fim ele mostra um token, parecido com 123456:ABC-def.");
  while (!bot) {
    token = (await terminal.question("Cole o token aqui: ")).trim();
    bot = /^\d+:[\w-]+$/.test(token) ? await buscarBot(token) : null;
    if (!bot) console.log("Esse token não funcionou. Copie de novo do BotFather.");
  }
  const outras = vars.split("\n").filter((l) => l.trim() && !/^TELEGRAM_TOKEN\s*=/.test(l));
  writeFileSync(".dev.vars", [...outras, `TELEGRAM_TOKEN=${token}`, ""].join("\n"), { mode: 0o600 });
}
console.log(`Bot encontrado: @${bot.username}`);

// 2. Cloudflare
passo(2, "Conta do Cloudflare");
if (/not authenticated/i.test(wrangler(["whoami"]).saida)) {
  console.log("Vai abrir o navegador. Entre na conta (ou crie uma, no plano Free) e clique em Allow.");
  if (!wrangler(["login"], { mostrar: true }).ok) sair("O login não terminou. Rode de novo: npm run instalar");
}
console.log("Conectado.");

// 3. Banco
passo(3, "Banco de dados");
const acharBanco = () =>
  JSON.parse(exigir(wrangler(["d1", "list", "--json"]), "listar os bancos").stdout).find((b) => b.name === BANCO)?.uuid;
let id = acharBanco();
const novo = !id;
if (novo) {
  exigir(wrangler(["d1", "create", BANCO]), "criar o banco");
  id = acharBanco();
  if (!id) sair("O banco foi criado, mas não apareceu na lista. Rode de novo em um minuto.");
}
const config = readFileSync("wrangler.jsonc", "utf8");
writeFileSync("wrangler.jsonc", config.replace(/("database_id":\s*")[^"]*"/, `$1${id}"`));
exigir(wrangler(["d1", "migrations", "apply", "DB", "--remote"]), "preparar o banco");
// O produto de exemplo da migração não interessa a quem está instalando.
if (novo) exigir(wrangler(["d1", "execute", "DB", "--remote", "--yes", "--command", "DELETE FROM buscas"]), "limpar o exemplo");
console.log(novo ? "Criado." : "Já existia, atualizado.");

// 4. Publicação
passo(4, "Publicação");
let publicacao = wrangler(["deploy"]);
if (!publicacao.ok && /workers\.dev subdomain|10063/.test(publicacao.saida)) {
  await esperarEnter('Conta nova: abra https://dash.cloudflare.com e entre em "Workers & Pages" uma vez.');
  publicacao = wrangler(["deploy"]);
}
exigir(publicacao, "publicar");
const url = publicacao.saida.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/)?.[0];
if (!url) sair(`Publicado, mas não achei o endereço na resposta:\n\n${publicacao.saida.trim()}`);
console.log("Publicado.");

// 5. Ligação com o Telegram
passo(5, "Ligar o bot a você");
do {
  await esperarEnter(`Abra https://t.me/${bot.username} e mande /start (ele ainda não responde).`);
} while (!node(["scripts/configurar-telegram.mjs", url]));
node(["scripts/perfil-telegram.mjs"]);

// 6. Histórico: melhora as primeiras respostas, mas o bot funciona sem ele.
passo(6, "Ofertas dos últimos 7 dias (leva cerca de 1 minuto)");
const sql = "historico-inicial.sql";
try {
  const lista = JSON.parse(wrangler(["d1", "execute", "DB", "--remote", "--json", "--command", "SELECT nome FROM canais"]).stdout);
  node(["scripts/preencher-historico.ts", sql, ...lista[0].results.map((c) => c.nome)]);
  if (!wrangler(["d1", "execute", "DB", "--remote", "--yes", "--file", sql]).ok) throw new Error("envio recusado");
} catch {
  console.log("Não deu para carregar o histórico. Tudo bem: ele se forma sozinho com o uso.");
} finally {
  rmSync(sql, { force: true });
}

terminal.close();
console.log(`\nPronto! Abra https://t.me/${bot.username} e mande /buscar.\nO Cloudflare pode levar até 15 minutos para começar as leituras. Confira com /status.`);
