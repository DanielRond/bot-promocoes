import { avisar, type Achado } from "./avisos.ts";
import { MUDAR_ALGUM, tocar } from "./botoes.ts";
import { executar } from "./comandos.ts";
import { lerConfig } from "./config.ts";
import { naFaixa } from "./dinheiro.ts";
import { avaliarFalha, gravarFalhas, montarAvisoDeFalha } from "./falhas.ts";
import { CRONS, doGrupo } from "./grupos.ts";
import { guardarPosts, limparAntigos } from "./historico.ts";
import { BOAS_VINDAS, lerDono, paginaDeInstalacao, reivindicar, segredoDoToken } from "./instalacao.ts";
import { lerCanal, type Canal } from "./leitura.ts";
import { lerOferta, type Busca } from "./oferta.ts";
import { confiavel, guardarPrecos, type Preco } from "./precos.ts";
import { enviarResumo, horaDoResumo } from "./resumo.ts";
import { registrarLeitura } from "./status.ts";
import { confirmarToque, enviar, type Mensagem } from "./telegram.ts";
import { atualizarWebhook } from "./webhook.ts";

interface Env {
  DB: D1Database;
  // Secrets. Na instalação pelo navegador só existe o token: o dono fica no banco
  // e o segredo é calculado (ver src/instalacao.ts).
  TELEGRAM_TOKEN?: string;
  DONO_ID?: string;
  WEBHOOK_SEGREDO?: string;
}

async function processar(canal: Canal, buscas: Busca[], env: Env) {
  try {
    const { posts, kb } = await lerCanal(canal);
    const inicial = canal.ultimo_post === 0;
    const achados: Achado[] = [];
    const precos: Preco[] = [];
    for (const p of posts) {
      for (const b of buscas) {
        const oferta = lerOferta(p.texto, b);
        if (!oferta) continue;
        if (confiavel(oferta)) precos.push({ termo: b.termo, canal: canal.nome, post: p.id, em: p.em, preco: oferta.preco });
        // Na primeira leitura os posts são antigos: não avisa.
        if (!inicial && naFaixa(oferta.preco, b)) {
          achados.push({ ...b, canal: canal.nome, id: p.id, post: `https://t.me/${canal.nome}/${p.id}`, ...oferta });
        }
      }
    }

    let avisados = 0;
    if (env.TELEGRAM_TOKEN && env.DONO_ID) {
      for (const a of achados) if (await avisar(a, env.DB, env.TELEGRAM_TOKEN, env.DONO_ID)) avisados++;
    }

    // Só avança depois de avisar: se o envio falhar, os posts são relidos.
    const ultimo = posts.at(-1)?.id;
    if (ultimo) {
      await env.DB.batch([
        guardarPosts(canal.nome, posts, env.DB),
        ...(precos.length ? [guardarPrecos(precos, env.DB)] : []),
        env.DB.prepare("UPDATE canais SET ultimo_post = ?1 WHERE nome = ?2 AND ultimo_post < ?1").bind(ultimo, canal.nome),
      ]);
    }
    return { canal: canal.nome, ok: true, inicial, novos: posts.length, kb, achados, avisados };
  } catch (e) {
    return { canal: canal.nome, ok: false, erro: e instanceof Error ? e.message : String(e) };
  }
}

interface Atualizacao {
  callback_query?: { id: string; data?: string; from: { id: number } };
  message?: { text?: string; from?: { id: number }; chat: { id: number; type: string } };
}

async function tratarFalhas(canais: Canal[], leituras: { ok: boolean }[], env: Env) {
  const agora = Math.floor(Date.now() / 1000);
  const mudancas = canais.flatMap((c, i) => avaliarFalha(c, leituras[i]!.ok, agora) ?? []);
  if (!mudancas.length) return;
  // Avisa antes de gravar: se o envio falhar, tenta de novo na próxima leitura.
  const html = montarAvisoDeFalha(mudancas);
  if (html && env.TELEGRAM_TOKEN && env.DONO_ID) await enviar(env.TELEGRAM_TOKEN, env.DONO_ID, { html });
  await gravarFalhas(mudancas, env.DB);
}

export default {
  async scheduled(evento, ambiente) {
    const config = await lerConfig(ambiente.DB);
    const env: Env = { ...ambiente, DONO_ID: ambiente.DONO_ID ?? config.get("dono") };
    const { TELEGRAM_TOKEN: token, DONO_ID: dono } = env;
    if (token && dono) {
      try {
        await atualizarWebhook(config, token, env.WEBHOOK_SEGREDO ?? (await segredoDoToken(token)), env.DB);
        const agora = Math.floor(Date.now() / 1000);
        if (evento.cron === CRONS[0] && horaDoResumo(agora, config)) {
          // No lugar de uma leitura, para não somar CPU. Os canais são lidos 5 min depois.
          await enviarResumo(agora, env.DB, token, dono);
          return;
        }
      } catch (e) {
        // Nada disto pode impedir a leitura dos canais.
        console.error("Falha antes da leitura:", e);
      }
    }
    const [todos, buscas] = await Promise.all([
      env.DB.prepare("SELECT * FROM canais ORDER BY nome").all<Canal>(),
      env.DB.prepare("SELECT termo, minimo, maximo FROM buscas").all<Busca>(),
    ]);
    const { grupo, itens: canais } = doGrupo(todos.results, evento.cron);
    // Cada canal grava o próprio avanço: se a CPU acabar no meio, o resto não se perde.
    const leituras = await Promise.all(canais.map((c) => processar(c, buscas.results, env)));
    const falhas = leituras.filter((l) => !l.ok).length;
    // Texto, e não objeto: o console local esconde objetos aninhados.
    console.log(JSON.stringify({ evento: "leitura", grupo, falhas, leituras }));
    const agora = Math.floor(Date.now() / 1000);
    await env.DB.batch([registrarLeitura(grupo, agora, env.DB), limparAntigos(env.DB, agora)]);
    await tratarFalhas(canais, leituras, env);
  },

  /** Webhook do Telegram. */
  async fetch(req, env) {
    const token = env.TELEGRAM_TOKEN;
    if (!env.DONO_ID) {
      const pagina = await paginaDeInstalacao(req, token, env.DB);
      if (pagina) return pagina;
    }
    if (!token) return new Response(null, { status: 404 });
    const segredo = env.WEBHOOK_SEGREDO ?? (await segredoDoToken(token));
    if (
      req.method !== "POST" ||
      req.headers.get("x-telegram-bot-api-secret-token") !== segredo
    ) {
      return new Response(null, { status: 404 });
    }

    const { message: m, callback_query: toque } = await req.json<Atualizacao>();
    if (toque) {
      const dono = env.DONO_ID ?? (await lerDono(env.DB));
      if (String(toque.from.id) !== dono) return new Response("ok");
      const [resposta] = await Promise.all([
        (toque.data === MUDAR_ALGUM ? executar("/mudarpreco", env.DB) : tocar(toque.data ?? "", env.DB)).catch((e): Mensagem => {
          console.error(e);
          return { html: "Algo deu errado. Tente de novo daqui a pouco." };
        }),
        confirmarToque(token, toque.id),
      ]);
      for (const parte of [resposta].flat()) await enviar(token, dono, parte);
      return new Response("ok");
    }
    if (!m?.text || !m.from || m.chat.type !== "private") return new Response("ok");
    if (!env.DONO_ID && (await reivindicar(m.text, m.from.id, env.DB))) {
      await enviar(token, String(m.from.id), { html: BOAS_VINDAS });
      return new Response("ok");
    }
    const dono = env.DONO_ID ?? (await lerDono(env.DB));
    if (String(m.from.id) === dono) {
      let resposta: Mensagem | Mensagem[];
      try {
        resposta = await executar(m.text, env.DB);
      } catch (e) {
        console.error(e);
        resposta = { html: "Algo deu errado. Tente de novo daqui a pouco." };
      }
      for (const parte of [resposta].flat()) await enviar(token, dono, parte);
    }
    return new Response("ok");
  },
} satisfies ExportedHandler<Env>;
