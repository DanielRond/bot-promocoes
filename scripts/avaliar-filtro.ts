#!/usr/bin/env node
// Mostra se o filtro consegue ler os posts de um produto em cada canal.
// Posts "não lidos" indicam formato de preço novo ou descarte correto: confira.
//
// Uso: node scripts/avaliar-filtro.ts "<produto>" <preço máximo> <canal> [...]

import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { formatarPreco, lerPreco } from "../src/dinheiro.ts";
import { acharOferta } from "../src/oferta.ts";
import { extrairPosts } from "../src/pagina.ts";

setDefaultAutoSelectFamilyAttemptTimeout(5_000);

const [termo, preco, ...canais] = process.argv.slice(2);
const maximo = lerPreco(preco ?? "");
if (!termo || !maximo || !canais.length) {
  console.error('Uso: node scripts/avaliar-filtro.ts "galaxy a36" 1100 <canal> [...]');
  process.exit(2);
}

// A última palavra costuma ser o modelo, que é o que melhor acha posts na busca do Telegram.
const modelo = termo.split(/\s+/).filter((p) => !p.startsWith("-")).at(-1)!;

const relatorios = await Promise.all(
  canais.map(async (canal) => {
    try {
      const r = await fetch(`https://t.me/s/${canal}?q=${encodeURIComponent(modelo)}`, {
        signal: AbortSignal.timeout(20_000),
      });
      const posts = extrairPosts(await r.text()).filter((p) => p.texto.toLowerCase().includes(modelo.toLowerCase()));
      const lidos = posts.map((p) => ({ ...p, oferta: acharOferta(p.texto, { termo, maximo: Number.MAX_SAFE_INTEGER }) }));
      const ate = lidos.filter((p) => p.oferta && p.oferta.preco <= maximo);
      const falhas = lidos.filter((p) => !p.oferta).slice(-3);
      return [
        `## ${canal}: ${posts.length} posts, ${lidos.filter((p) => p.oferta).length} lidos, ${ate.length} até ${formatarPreco(maximo)}`,
        ...ate.slice(-5).map((p) => `   ${p.id}: ${formatarPreco(p.oferta!.preco)} cupom ${p.oferta!.cupom ?? "-"}`),
        ...falhas.map((p) => `   não lido ${p.id}: ${p.texto.replace(/\s*\n\s*/g, " / ").slice(0, 280)}`),
      ].join("\n");
    } catch (e) {
      return `## ${canal}: erro: ${e instanceof Error ? e.message : e}`;
    }
  }),
);
console.log(relatorios.join("\n"));
