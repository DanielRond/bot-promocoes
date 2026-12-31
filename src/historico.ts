import { formatarPreco, naFaixa, type Faixa } from "./dinheiro.ts";
import { lerOferta, NOMES_CORTADOS, normalizar, separado, type Busca, type Oferta } from "./oferta.ts";
import type { Post } from "./pagina.ts";
import { confiavel } from "./precos.ts";
import { linkDoPost } from "./telegram.ts";

export const DIAS = 7;
const MAX_TEXTO = 1000;
/** Posts analisados por busca. Protege o limite de CPU em termos muito comuns, como "fone". */
const MAX_POSTS = 100;
/** Posts analisados somando todos os produtos do /atualizar, pelo mesmo motivo. */
const MAX_POSTS_TOTAL = 200;

interface PostGuardado extends Post {
  canal: string;
}

export const temPreco = (texto: string) => /R\$\s*\d|\bpor\s+[\d.,]+\s+(?:no|via)\s+pix/i.test(texto);

/** Um só comando, qualquer que seja o número de posts. */
export function guardarPosts(canal: string, posts: Post[], db: D1Database): D1PreparedStatement {
  const linhas = posts.filter((p) => temPreco(p.texto)).map((p) => [p.id, p.em, p.texto.slice(0, MAX_TEXTO)]);
  return db
    .prepare(
      `INSERT OR IGNORE INTO posts (canal, id, em, texto)
       SELECT ?1, value ->> 0, value ->> 1, value ->> 2 FROM json_each(?2)`,
    )
    .bind(canal, JSON.stringify(linhas));
}

export function limparAntigos(db: D1Database, agora: number): D1PreparedStatement {
  return db.prepare("DELETE FROM posts WHERE em < ?1").bind(agora - DIAS * 86400);
}

/**
 * Condições LIKE para pré-selecionar posts no banco. São mais frouxas que o
 * filtro de verdade (lerOferta), nunca mais rígidas: "_" cobre letras que podem
 * ter acento.
 */
export function condicoes(termo: string): { sql: string; valores: string[] } {
  const valores: string[] = [];
  const partes = normalizar(termo)
    .split(/\s+/)
    .filter((p) => p && !p.startsWith("-"))
    .map((p) => {
      if (p === "samsung" || p === "galaxy") return "(texto LIKE '%samsung%' OR texto LIKE '%galaxy%')";
      // O D1 recusa padrões com mais de 50 bytes.
      const padrao = (f: string) => `%${f.slice(0, 30).replace(/^(\d+)(gb|tb)$/, "$1%$2").replace(/[aeiouc]|[^\x20-\x7e]/g, "_")}%`;
      const outra = separado(p);
      const padroes = [padrao(p), ...(outra ? [padrao(outra)] : []), ...NOMES_CORTADOS.filter((n) => n.palavra === p).map((n) => n.like)];
      valores.push(...padroes);
      return padroes.length === 1 ? "texto LIKE ?" : `(${padroes.map(() => "texto LIKE ?").join(" OR ")})`;
    });
  return { sql: partes.join(" AND "), valores };
}

export interface Encontrada extends Oferta {
  canal: string;
  id: number;
  em: number;
}

/** Ofertas de cada produto, da mais recente à mais antiga, a qualquer preço. Uma só ida ao banco. */
export async function buscarNoHistorico(buscas: Busca[], db: D1Database): Promise<Encontrada[][]> {
  if (!buscas.length) return [];
  const limite = Math.min(MAX_POSTS, Math.floor(MAX_POSTS_TOTAL / buscas.length));
  const respostas = await db.batch<PostGuardado>(
    buscas.map((b) => {
      const { sql, valores } = condicoes(b.termo);
      return db.prepare(`SELECT canal, id, em, texto FROM posts WHERE ${sql} ORDER BY em DESC LIMIT ${limite}`).bind(...valores);
    }),
  );
  return buscas.map((busca, i) =>
    respostas[i]!.results.flatMap(({ texto, ...post }) => {
      const oferta = lerOferta(texto, busca);
      return oferta ? [{ ...post, ...oferta }] : [];
    }),
  );
}

export function haQuanto(segundos: number): string {
  const plural = (n: number, um: string, varios: string) => `há ${n} ${n === 1 ? um : varios}`;
  if (segundos < 3600) return plural(Math.max(1, Math.floor(segundos / 60)), "minuto", "minutos");
  if (segundos < 86400) return plural(Math.floor(segundos / 3600), "hora", "horas");
  return plural(Math.floor(segundos / 86400), "dia", "dias");
}

/** Últimas 3 ofertas na faixa ou, se não houver, a mais barata do período. */
export function resumir(ofertas: Encontrada[], faixa: Faixa, agora: number): string {
  const confiaveis = ofertas.filter((o) => confiavel(o) && o.preco >= (faixa.minimo ?? 0));
  if (!confiaveis.length) return `Não vi esse produto${faixa.minimo ? " a partir desse preço" : ""} nos canais nos últimos ${DIAS} dias.`;

  const linha = (o: Encontrada) =>
    `<b>${formatarPreco(o.preco)}</b> - ${haQuanto(agora - o.em)} - ${linkDoPost(o.canal, o.id)}`;

  // Vários canais postam a mesma oferta: um preço só aparece uma vez.
  const vistos = new Set<number>();
  const noLimite = confiaveis.filter((o) => naFaixa(o.preco, faixa) && !vistos.has(o.preco) && vistos.add(o.preco)).slice(0, 3);
  if (noLimite.length) {
    return `<b>${noLimite.length > 1 ? "Últimas ofertas" : "Última oferta"} no seu preço</b>\n${noLimite.map(linha).join("\n")}\n\n<i>${noLimite.length > 1 ? "Podem" : "Pode"} já ter acabado.</i>`;
  }
  const menor = confiaveis.reduce((a, b) => (b.preco < a.preco ? b : a));
  return `Nada no seu preço nos últimos ${DIAS} dias. O mais barato que vi:\n${linha(menor)}`;
}
