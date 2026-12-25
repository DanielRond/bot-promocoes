#!/usr/bin/env node
// Atualiza foto, descrições e menu de comandos do bot. Usa o token de .dev.vars.
// Uso: node scripts/perfil-telegram.mjs
//      node scripts/perfil-telegram.mjs --so-foto   (só gera o JPG, sem falar com o Telegram)
// Para mudar a foto, edite assets/perfil.svg: o JPG é gerado aqui. Os textos ficam em src/perfil.ts.

import { readFileSync, writeFileSync } from "node:fs";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { aplicarPerfil } from "../src/perfil.ts";

setDefaultAutoSelectFamilyAttemptTimeout(5_000);
const caminho = (nome) => fileURLToPath(new URL(`../${nome}`, import.meta.url));

const foto = await sharp(caminho("assets/perfil.svg")).jpeg({ quality: 92 }).toBuffer();
writeFileSync(caminho("assets/perfil.jpg"), foto);

if (!process.argv.includes("--so-foto")) {
  const token = readFileSync(caminho(".dev.vars"), "utf8").match(/^TELEGRAM_TOKEN\s*=\s*["']?(\d+:[\w-]+)/m)?.[1];
  if (!token) throw new Error("TELEGRAM_TOKEN não encontrado em .dev.vars");
  const falhas = await aplicarPerfil(token, foto);
  console.log(falhas.length ? `Falhou: ${falhas.join(", ")}` : "Perfil atualizado.");
  if (falhas.length) process.exitCode = 1;
}
