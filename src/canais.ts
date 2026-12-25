import { guardarPosts, temPreco } from "./historico.ts";
import { ehPaginaDeCanal, extrairPosts, nomeOficial } from "./pagina.ts";
import { escapar } from "./telegram.ts";

const MAX_CANAIS = 20;

/** "https://t.me/s/canal/123", "@canal" ou "canal" vira "canal"; null se não puder ser um canal público. */
export function lerNomeDeCanal(texto: string): string | null {
  const nome = texto.trim().replace(/^(?:https?:\/\/)?(?:www\.)?t(?:elegram)?\.me\/(?:s\/)?/i, "").replace(/^@/, "").replace(/[/?].*$/, "");
  return /^[a-z]\w{3,31}$/i.test(nome) ? nome : null;
}

export async function listarCanais(db: D1Database): Promise<string> {
  const { results } = await db
    .prepare("SELECT nome, falha_desde FROM canais ORDER BY nome COLLATE NOCASE")
    .all<{ nome: string; falha_desde: number | null }>();
  const itens = results.map((c) => `@${escapar(c.nome)}${c.falha_desde ? " <i>(com falha na leitura)</i>" : ""}`);
  return `<b>Canais acompanhados (${itens.length} de ${MAX_CANAIS})</b>\n\n${itens.join("\n") || "Nenhum."}\n\n/adicionarcanal\n/removercanal`;
}

export async function adicionarCanal(texto: string, db: D1Database): Promise<string> {
  const pedido = lerNomeDeCanal(texto);
  if (!pedido) return "Não reconheci esse canal. Mande o nome ou o link, como <code>t.me/pelandobr</code>.\nCanais privados (links com +) não funcionam.";

  let html: string;
  try {
    const r = await fetch(`https://t.me/s/${pedido}`, { signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    html = await r.text();
  } catch (e) {
    console.warn("Falha ao testar canal:", e);
    return "Não consegui falar com o Telegram agora. Tente de novo daqui a pouco.";
  }
  const posts = ehPaginaDeCanal(html) ? extrairPosts(html) : [];
  // O nome oficial evita cadastrar duas vezes um canal que tem mais de um endereço.
  const nome = nomeOficial(html);
  if (!posts.length || !nome) {
    return `@${escapar(pedido)} não tem página pública que eu consiga ler. Pode ser um grupo, um canal privado ou um nome errado.`;
  }

  const { meta } = await db
    .prepare(
      `INSERT INTO canais (nome, ultimo_post)
       SELECT ?1, ?2
       WHERE NOT EXISTS (SELECT 1 FROM canais WHERE nome = ?1 COLLATE NOCASE)
         AND (SELECT count(*) FROM canais) < ?3`,
    )
    .bind(nome, posts.at(-1)!.id, MAX_CANAIS)
    .run();
  if (!meta.changes) {
    const existe = await db.prepare("SELECT 1 FROM canais WHERE nome = ?1 COLLATE NOCASE").bind(nome).first();
    return existe ? `Já acompanho @${escapar(nome)}.` : `O limite é de ${MAX_CANAIS} canais. Tire algum com /removercanal.`;
  }

  await guardarPosts(nome, posts, db).run();
  const comPreco = posts.filter((p) => temPreco(p.texto)).length;
  const alerta = comPreco < posts.length / 4 ? "\n\n<i>Atenção: poucos posts recentes têm preço. Talvez ele não renda avisos.</i>" : "";
  return `Agora acompanho <b>@${escapar(nome)}</b>.\n${comPreco} dos ${posts.length} posts mais recentes têm preço.${alerta}`;
}

export async function removerCanal(texto: string, db: D1Database): Promise<string> {
  const nome = lerNomeDeCanal(texto);
  const removido = nome && (await db
    .prepare("DELETE FROM canais WHERE nome = ?1 COLLATE NOCASE RETURNING nome")
    .bind(nome)
    .first<{ nome: string }>());
  return removido ? `Parei de ler @${escapar(removido.nome)}.` : `Não achei "${escapar(texto)}". Veja a lista com /canais.`;
}
