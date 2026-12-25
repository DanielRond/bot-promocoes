#!/usr/bin/env node
// Liga o bot do Telegram ao Worker já publicado. Pode ser rodado de novo.
//
// Antes: crie o bot no @BotFather, mande /start para ele e coloque em .dev.vars:
//   TELEGRAM_TOKEN=...
// Uso: node scripts/configurar-telegram.mjs <url-do-worker> [id-do-dono]
//
// O token nunca é impresso.

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";

setDefaultAutoSelectFamilyAttemptTimeout(5_000);

function sair(msg) {
  console.error(msg);
  process.exit(1);
}

const [url, idInformado] = process.argv.slice(2);
if (!/^https:\/\/\S+$/.test(url ?? "")) sair("Uso: node scripts/configurar-telegram.mjs <url-do-worker> [id-do-dono]");

let vars = "";
try {
  vars = readFileSync(new URL("../.dev.vars", import.meta.url), "utf8");
} catch {}
const token = vars.match(/^TELEGRAM_TOKEN\s*=\s*["']?(\d+:[\w-]+)["']?\s*$/m)?.[1];
if (!token) sair("Coloque TELEGRAM_TOKEN=<token do BotFather> no arquivo .dev.vars");

async function api(metodo, corpo = {}) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${metodo}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corpo),
  }).catch(() => sair(`Sem conexão com o Telegram (${metodo}).`));
  const j = await r.json();
  if (!j.ok) sair(`Telegram recusou ${metodo}: ${j.description}`);
  return j.result;
}

const bot = await api("getMe");

let dono = idInformado;
if (!dono) {
  // getUpdates só funciona sem webhook ativo.
  await api("deleteWebhook");
  const pessoas = new Map();
  for (const u of await api("getUpdates")) {
    const m = u.message;
    if (m?.chat.type === "private") pessoas.set(m.from.id, m.from.first_name);
  }
  if (!pessoas.size) sair(`Mande /start para @${bot.username} no Telegram e rode de novo.`);
  if (pessoas.size > 1) {
    sair("Mais de uma pessoa escreveu para o bot. Rode de novo com o seu ID no fim:\n" +
      [...pessoas].map(([id, nome]) => `  ${id} (${nome})`).join("\n"));
  }
  const [[id, nome]] = pessoas;
  dono = String(id);
  console.log(`Dono do bot: ${nome}`);
}
if (!/^\d+$/.test(dono)) sair("O ID do dono deve ter só números.");

const segredo = randomBytes(32).toString("hex");
const r = spawnSync("npx", ["wrangler", "secret", "bulk"], {
  input: JSON.stringify({ TELEGRAM_TOKEN: token, DONO_ID: dono, WEBHOOK_SEGREDO: segredo }),
  stdio: ["pipe", "ignore", "inherit"],
});
if (r.status !== 0) sair("Não consegui gravar os secrets no Cloudflare.");

await api("setWebhook", { url, secret_token: segredo, allowed_updates: ["message"], drop_pending_updates: true });
await api("setMyCommands", {
  commands: [
    { command: "buscar", description: "Acompanhar um produto até um preço" },
    { command: "listar", description: "Ver os produtos acompanhados" },
    { command: "remover", description: "Parar de acompanhar um produto" },
    { command: "ajuda", description: "Ver exemplos" },
  ],
});
console.log(`Pronto! Mande /listar para @${bot.username}.`);
