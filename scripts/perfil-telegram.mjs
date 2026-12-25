#!/usr/bin/env node
// Atualiza foto, descrições e menu de comandos do bot. Usa o token de .dev.vars.
// Uso: node scripts/perfil-telegram.mjs
// Para mudar a foto, edite assets/perfil.svg: o JPG é gerado aqui.

import { readFileSync } from "node:fs";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import sharp from "sharp";

setDefaultAutoSelectFamilyAttemptTimeout(5_000);
const raiz = new URL("../", import.meta.url);
const token = readFileSync(new URL(".dev.vars", raiz), "utf8").match(/^TELEGRAM_TOKEN\s*=\s*["']?(\d+:[\w-]+)/m)?.[1];
if (!token) throw new Error("TELEGRAM_TOKEN não encontrado em .dev.vars");

async function api(metodo, campos) {
  const corpo = new FormData();
  for (const [k, v] of Object.entries(campos)) corpo.append(k, v instanceof Blob || typeof v === "string" ? v : JSON.stringify(v));
  const r = await fetch(`https://api.telegram.org/bot${token}/${metodo}`, { method: "POST", body: corpo });
  const j = await r.json();
  console.log(metodo, j.ok ? "ok" : `falhou: ${j.description}`);
  if (!j.ok) process.exitCode = 1;
}

const foto = await sharp(new URL("assets/perfil.svg", raiz).pathname).jpeg({ quality: 92 }).toBuffer();
await api("setMyProfilePhoto", {
  photo: { type: "static", photo: "attach://foto" },
  foto: new Blob([foto], { type: "image/jpeg" }),
});
await api("setMyShortDescription", { short_description: "Aviso quando o produto que você quer aparece no preço certo." });
await api("setMyDescription", {
  description:
    "Diga o produto e o preço máximo. Eu acompanho canais de promoção e aviso quando aparecer, com cupom e link.\n\nToque em Iniciar para ver os comandos.",
});
await api("setMyCommands", {
  commands: [
    { command: "buscar", description: "Acompanhar um produto até um preço" },
    { command: "listar", description: "Ver os produtos acompanhados" },
    { command: "precos", description: "Ver menor preço e preço típico" },
    { command: "remover", description: "Parar de acompanhar um produto" },
    { command: "canais", description: "Ver os canais que eu leio" },
    { command: "adicionarcanal", description: "Ler um canal novo" },
    { command: "removercanal", description: "Parar de ler um canal" },
    { command: "status", description: "Ver se está tudo funcionando" },
    { command: "exemplo", description: "Ver como é um aviso" },
    { command: "ajuda", description: "Aprender a usar" },
  ],
});
