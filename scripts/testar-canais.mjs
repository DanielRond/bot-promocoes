#!/usr/bin/env node
// Verifica se canais do Telegram têm página pública legível e, opcionalmente,
// quais posts recentes citam um termo. Sem dependências (Node 20+).
//
// Uso: node scripts/testar-canais.mjs [--termo "A36"] <canal|link> [...]

import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";

// O padrão do Node (250 ms) derruba conexões lentas com o Telegram.
setDefaultAutoSelectFamilyAttemptTimeout(5_000);

const args = process.argv.slice(2);
let termo = null;
const i = args.indexOf("--termo");
if (i !== -1) termo = args.splice(i, 2)[1];
if (!args.length || (i !== -1 && !termo)) {
  console.error('Uso: node scripts/testar-canais.mjs [--termo "A36"] <canal|link> [...]');
  process.exit(2);
}

const nome = (c) => c.replace(/^(https?:\/\/)?t\.me\/(s\/)?/, "").replace(/^@/, "").replace(/\/.*$/, "");

const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };
const texto = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&(amp|lt|gt|quot|nbsp);/g, (_, e) => ENTIDADES[e])
    .replace(/\s+/g, " ")
    .trim();

async function abrir(canal, busca) {
  const url = `https://t.me/s/${canal}` + (busca ? `?q=${encodeURIComponent(busca)}` : "");
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const html = await r.text();
  const posts = html
    .split('<div class="tgme_widget_message_wrap')
    .slice(1)
    .map((b) => ({
      data: b.match(/<time datetime="([^"]+)" class="time"/)?.[1],
      texto: texto(b.match(/js-message_text[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? ""),
    }))
    .filter((p) => p.data);
  return {
    kb: Math.round(html.length / 1024),
    titulo: texto(html.match(/og:title" content="([^"]*)/)?.[1] ?? "?"),
    inscritos: html.match(/counter_value">([^<]*)<\/span> <span class="counter_type">subscriber/)?.[1] ?? "?",
    posts,
  };
}

const horas = (ms) => (ms / 3_600_000).toFixed(1) + "h";
let falhas = 0;

for (const canal of args.map(nome)) {
  try {
    const { posts, titulo, inscritos, kb } = await abrir(canal);
    if (!posts.length) {
      falhas++;
      console.log(`✗ ${canal} | sem página pública | ${titulo}`);
      continue;
    }
    const ini = Date.parse(posts[0].data);
    const fim = Date.parse(posts.at(-1).data);
    const conta = (re) => posts.filter((p) => re.test(p.texto)).length;
    console.log(
      `✓ ${canal} | ${titulo} | ${inscritos} inscritos | ${posts.length} posts em ${horas(fim - ini)}` +
        ` | último há ${horas(Date.now() - fim)} | com preço ${conta(/R\$/)} | com cupom ${conta(/cupom/i)} | ${kb} KB`,
    );
    if (termo) {
      const achados = (await abrir(canal, termo)).posts.filter((p) =>
        p.texto.toLowerCase().includes(termo.toLowerCase()),
      );
      console.log(`    "${termo}": ${achados.length} posts na 1ª página da busca`);
      for (const p of achados.slice(-3)) console.log(`    ${p.data.slice(0, 10)} ${p.texto.slice(0, 260)}`);
    }
  } catch (e) {
    falhas++;
    console.log(`✗ ${canal} | erro: ${e.message}`);
  }
}
process.exit(falhas ? 1 : 0);
