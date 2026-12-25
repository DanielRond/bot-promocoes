import { lerCanal, type Canal } from "./leitura.ts";
import { acharOferta, type Busca } from "./oferta.ts";

interface Env {
  DB: D1Database;
}

async function processar(canal: Canal, buscas: Busca[], env: Env) {
  try {
    const { posts, kb } = await lerCanal(canal);
    const inicial = canal.ultimo_post === 0;
    // Na primeira leitura os posts são antigos: só marca onde começar.
    const ofertas = inicial
      ? []
      : posts.flatMap((p) =>
          buscas.flatMap((b) => {
            const oferta = acharOferta(p.texto, b);
            return oferta ? [{ termo: b.termo, post: `https://t.me/${canal.nome}/${p.id}`, ...oferta }] : [];
          }),
        );

    const ultimo = posts.at(-1)?.id;
    if (ultimo) {
      await env.DB.prepare("UPDATE canais SET ultimo_post = ?1 WHERE nome = ?2 AND ultimo_post < ?1")
        .bind(ultimo, canal.nome)
        .run();
    }
    return { canal: canal.nome, ok: true, inicial, novos: posts.length, kb, ofertas };
  } catch (e) {
    return { canal: canal.nome, ok: false, erro: e instanceof Error ? e.message : String(e) };
  }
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
} satisfies ExportedHandler<Env>;
