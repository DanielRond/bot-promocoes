#!/usr/bin/env node
// Gera o SQL com os posts dos últimos dias, para o histórico não começar vazio.
// Roda no PC porque abrir tantas páginas passaria do limite de CPU do Worker.
//
// Uso: node scripts/preencher-historico.ts <saida.sql> <canal> [...]
//      npx wrangler d1 execute DB --remote --file <saida.sql>

import { writeFileSync } from "node:fs";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { setTimeout as esperar } from "node:timers/promises";
import { DIAS, temPreco } from "../src/historico.ts";
import { extrairPosts, type Post } from "../src/pagina.ts";

setDefaultAutoSelectFamilyAttemptTimeout(5_000);
const [saida, ...canais] = process.argv.slice(2);
if (!saida?.endsWith(".sql") || !canais.length) {
  console.error("Uso: node scripts/preencher-historico.ts <saida.sql> <canal> [...]");
  process.exit(2);
}
const inicio = Date.now() / 1000 - DIAS * 86400;
const aspas = (s: string) => `'${s.replaceAll("'", "''").replaceAll("\0", "")}'`;

async function ler(canal: string): Promise<Post[]> {
  const posts: Post[] = [];
  let antes = 0;
  for (let pagina = 0; pagina < 120; pagina++) {
    const r = await fetch(`https://t.me/s/${canal}${antes ? `?before=${antes}` : ""}`, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const lote = extrairPosts(await r.text());
    if (!lote.length || lote[0]!.id === antes) break;
    posts.push(...lote.filter((p) => p.em >= inicio && temPreco(p.texto)));
    if (lote[0]!.em < inicio) break;
    antes = lote[0]!.id;
    await esperar(150);
  }
  return posts;
}

const sql: string[] = [];
await Promise.all(
  canais.map(async (canal) => {
    try {
      const posts = await ler(canal);
      for (const p of posts) {
        sql.push(`INSERT OR IGNORE INTO posts (canal, id, em, texto) VALUES (${aspas(canal)}, ${p.id}, ${p.em}, ${aspas(p.texto.slice(0, 1000))});`);
      }
      console.log(`${canal}: ${posts.length} posts`);
    } catch (e) {
      console.log(`${canal}: erro: ${e instanceof Error ? e.message : e}`);
      process.exitCode = 1;
    }
  }),
);
writeFileSync(saida, sql.join("\n") + "\n");
console.log(`Total: ${sql.length}`);
