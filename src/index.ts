import { lerCanal, type Canal } from "./leitura.ts";

interface Env {
  DB: D1Database;
}

async function processar(canal: Canal, env: Env) {
  try {
    const { posts, kb } = await lerCanal(canal);
    const ultimo = posts.at(-1)?.id;
    if (ultimo) {
      await env.DB.prepare("UPDATE canais SET ultimo_post = ?1 WHERE nome = ?2 AND ultimo_post < ?1")
        .bind(ultimo, canal.nome)
        .run();
    }
    return { canal: canal.nome, ok: true, inicial: canal.ultimo_post === 0, novos: posts.length, kb };
  } catch (e) {
    return { canal: canal.nome, ok: false, erro: e instanceof Error ? e.message : String(e) };
  }
}

export default {
  async scheduled(_evento, env) {
    const { results } = await env.DB.prepare("SELECT nome, ultimo_post FROM canais").all<Canal>();
    // Cada canal grava o próprio avanço: se a CPU acabar no meio, o resto não se perde.
    const canais = await Promise.all(results.map((c) => processar(c, env)));
    console.log({ evento: "leitura", falhas: canais.filter((c) => !c.ok).length, canais });
  },
} satisfies ExportedHandler<Env>;
