#!/usr/bin/env node
// Gera o SQL com os preços antigos de um produto, pela busca de cada canal.
// É uma amostra: a busca do Telegram devolve uns 22 posts por canal.
// Roda no PC porque abrir tantas páginas passaria do limite de CPU do Worker.
//
// Uso: node scripts/preencher-precos.ts <saida.sql> "<produto>" <preço máximo> <canal> [...]
//      npx wrangler d1 execute DB --remote --file <saida.sql>
// O produto precisa ser igual ao do /listar.

import { writeFileSync } from "node:fs";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { setTimeout as esperar } from "node:timers/promises";
import { lerPreco } from "../src/dinheiro.ts";
import { lerOferta } from "../src/oferta.ts";
import { extrairPosts } from "../src/pagina.ts";
import { confiavel, resumirPrecos, type Preco } from "../src/precos.ts";

const MESES = 6;
setDefaultAutoSelectFamilyAttemptTimeout(5_000);

const [saida, termoOriginal, limite, ...canais] = process.argv.slice(2);
const maximo = lerPreco(limite ?? "");
if (!saida?.endsWith(".sql") || !termoOriginal || !maximo || !canais.length) {
  console.error('Uso: node scripts/preencher-precos.ts <saida.sql> "galaxy a36" 1100 <canal> [...]');
  process.exit(2);
}
const termo = termoOriginal.toLowerCase();
const agora = Math.floor(Date.now() / 1000);
const inicio = agora - MESES * 30 * 86400;
const modelo = termo.split(/\s+/).filter((p) => !p.startsWith("-")).at(-1)!;
const aspas = (s: string) => `'${s.replaceAll("'", "''")}'`;

async function ler(canal: string): Promise<Preco[]> {
  const precos: Preco[] = [];
  let antes = 0;
  for (let pagina = 0; pagina < 60; pagina++) {
    const url = `https://t.me/s/${canal}?q=${encodeURIComponent(modelo)}${antes ? `&before=${antes}` : ""}`;
    const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const lote = extrairPosts(await r.text());
    if (!lote.length || lote[0]!.id === antes) break;
    for (const p of lote) {
      // Aqui oferta encerrada interessa: o preço existiu.
      const oferta = p.em >= inicio ? lerOferta(p.texto.replace(/encerrad[oa]/gi, ""), { termo, maximo: maximo! }) : null;
      if (oferta && confiavel(oferta)) precos.push({ termo, canal, post: p.id, em: p.em, preco: oferta.preco });
    }
    if (lote[0]!.em < inicio) break;
    antes = lote[0]!.id;
    await esperar(150);
  }
  return precos;
}

const todos = (
  await Promise.all(
    canais.map(async (canal) => {
      try {
        const precos = await ler(canal);
        console.log(`${canal}: ${precos.length} preços`);
        return precos;
      } catch (e) {
        console.log(`${canal}: erro: ${e instanceof Error ? e.message : e}`);
        process.exitCode = 1;
        return [];
      }
    }),
  )
).flat();

writeFileSync(
  saida,
  todos.map((p) => `INSERT OR IGNORE INTO precos VALUES (${aspas(p.termo)}, ${aspas(p.canal)}, ${p.post}, ${p.em}, ${p.preco});`).join("\n") + "\n",
);
console.log(`\n${resumirPrecos({ termo, maximo }, todos, agora).replace(/<[^>]+>/g, "")}`);
