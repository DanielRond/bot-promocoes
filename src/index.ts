import { avisar, type Achado } from "./avisos.ts";
import { executar } from "./comandos.ts";
import { lerCanal, type Canal } from "./leitura.ts";
import { acharOferta, type Busca } from "./oferta.ts";
import { enviar, type Mensagem } from "./telegram.ts";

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
    // Na primeira leitura os posts são antigos: só marca onde começar.
    const achados: Achado[] = inicial
      ? []
      : posts.flatMap((p) =>
          buscas.flatMap((b) => {
            const oferta = acharOferta(p.texto, b);
            return oferta ? [{ ...b, canal: canal.nome, post: `https://t.me/${canal.nome}/${p.id}`, ...oferta }] : [];
          }),
        );

    let avisados = 0;
    if (env.TELEGRAM_TOKEN && env.DONO_ID) {
      for (const a of achados) if (await avisar(a, env.DB, env.TELEGRAM_TOKEN, env.DONO_ID)) avisados++;
    }

    // Só avança depois de avisar: se o envio falhar, os posts são relidos.
    const ultimo = posts.at(-1)?.id;
    if (ultimo) {
      await env.DB.prepare("UPDATE canais SET ultimo_post = ?1 WHERE nome = ?2 AND ultimo_post < ?1")
        .bind(ultimo, canal.nome)
        .run();
    }
    return { canal: canal.nome, ok: true, inicial, novos: posts.length, kb, achados, avisados };
  } catch (e) {
    return { canal: canal.nome, ok: false, erro: e instanceof Error ? e.message : String(e) };
  }
}

interface Atualizacao {
  message?: { text?: string; from?: { id: number }; chat: { id: number; type: string } };
}

export default {
  async scheduled(_evento, env) {
    const [canais, buscas] = await Promise.all([
      env.DB.prepare("SELECT nome, ultimo_post FROM canais").all<Canal>(),
      env.DB.prepare("SELECT termo, maximo FROM buscas").all<Busca>(),
    ]);
    // Cada canal grava o próprio avanço: se a CPU acabar no meio, o resto não se perde.
    const leituras = await Promise.all(canais.results.map((c) => processar(c, buscas.results, env)));
    const falhas = leituras.filter((l) => !l.ok).length;
    // Texto, e não objeto: o console local esconde objetos aninhados.
    console.log(JSON.stringify({ evento: "leitura", falhas, leituras }));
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
