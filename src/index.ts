import { avisar, type Achado } from "./avisos.ts";
import { executar } from "./comandos.ts";
import { avaliarFalha, gravarFalhas, montarAvisoDeFalha } from "./falhas.ts";
import { guardarPosts, limparAntigos } from "./historico.ts";
import { lerCanal, type Canal } from "./leitura.ts";
import { lerOferta, type Busca } from "./oferta.ts";
import { confiavel, guardarPrecos, type Preco } from "./precos.ts";
import { enviar, type Mensagem } from "./telegram.ts";

/** Igual ao primeiro agendamento de wrangler.jsonc. */
const CRON_GRUPO_0 = "*/5 * * * *";

interface Env {
  DB: D1Database;
  // Secrets: ausentes até rodar scripts/configurar-telegram.mjs.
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
        if (!inicial && oferta.preco <= b.maximo) {
          achados.push({ ...b, canal: canal.nome, post: `https://t.me/${canal.nome}/${p.id}`, ...oferta });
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
  async scheduled(evento, env) {
    const [todos, buscas] = await Promise.all([
      env.DB.prepare("SELECT * FROM canais ORDER BY nome").all<Canal>(),
      env.DB.prepare("SELECT termo, maximo FROM buscas").all<Busca>(),
    ]);
    // Dois agendamentos dividem os canais para caber no limite de CPU.
    const grupo = evento.cron === CRON_GRUPO_0 ? 0 : 1;
    const canais = todos.results.filter((_, i) => i % 2 === grupo);
    // Cada canal grava o próprio avanço: se a CPU acabar no meio, o resto não se perde.
    const leituras = await Promise.all(canais.map((c) => processar(c, buscas.results, env)));
    const falhas = leituras.filter((l) => !l.ok).length;
    // Texto, e não objeto: o console local esconde objetos aninhados.
    console.log(JSON.stringify({ evento: "leitura", grupo, falhas, leituras }));
    await tratarFalhas(canais, leituras, env);
    await limparAntigos(env.DB, Math.floor(Date.now() / 1000));
  },

  /** Webhook do Telegram. */
  async fetch(req, env) {
    const { TELEGRAM_TOKEN: token, DONO_ID: dono, WEBHOOK_SEGREDO: segredo } = env;
    if (
      !token || !dono || !segredo ||
      req.method !== "POST" ||
      req.headers.get("x-telegram-bot-api-secret-token") !== segredo
    ) {
      return new Response(null, { status: 404 });
    }

    const { message: m } = await req.json<Atualizacao>();
    if (m?.text && m.chat.type === "private" && String(m.from?.id) === dono) {
      let resposta: Mensagem;
      try {
        resposta = await executar(m.text, env.DB);
      } catch (e) {
        console.error(e);
        resposta = { html: "Algo deu errado. Tente de novo daqui a pouco." };
      }
      await enviar(token, dono, resposta);
    }
    return new Response("ok");
  },
} satisfies ExportedHandler<Env>;
