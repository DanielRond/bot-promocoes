import { descreverFaixa, formatarPreco, naFaixa } from "./dinheiro.ts";
import { haQuanto } from "./historico.ts";
import type { Busca, Oferta } from "./oferta.ts";
import { escapar, linkDoPost } from "./telegram.ts";

export interface Preco {
  termo: string;
  canal: string;
  post: number;
  em: number;
  preco: number;
}

/** Preço suspeito não entra no histórico: um "R$ 1" seria o menor para sempre. */
export const confiavel = (o: Oferta) => !o.ressalvas.includes("preço muito baixo");

export function guardarPrecos(precos: Preco[], db: D1Database): D1PreparedStatement {
  const linhas = precos.map((p) => [p.termo, p.canal, p.post, p.em, p.preco]);
  return db
    .prepare(
      `INSERT OR IGNORE INTO precos (termo, canal, post, em, preco)
       SELECT value ->> 0, value ->> 1, value ->> 2, value ->> 3, value ->> 4 FROM json_each(?1)`,
    )
    .bind(JSON.stringify(linhas));
}

const BRASILIA_S = 3 * 3600;

/** Meia-noite de Brasília do dia em questão. */
export const inicioDoDia = (em: number) => Math.floor((em - BRASILIA_S) / 86400) * 86400 + BRASILIA_S;

/** Dia no horário de Brasília. */
const dia = (em: number) => new Date((em - BRASILIA_S) * 1000).toISOString().slice(0, 10);
export const dataBr = (em: number) => dia(em).split("-").reverse().join("/");

export function resumirPrecos(busca: Busca, precos: Preco[], agora: number): string {
  const cabecalho = `<b>${escapar(busca.termo)}</b>\nSeu preço: ${descreverFaixa(busca)}`;
  // Abaixo do mínimo é o que a pessoa não quer ver: não conta nem como menor preço.
  precos = precos.filter((p) => p.preco >= (busca.minimo ?? 0));
  if (!precos.length) return `${cabecalho}\n\nAinda não tenho preços desse produto. Eles vão se acumular conforme os canais postarem.`;

  // Vários canais postam a mesma oferta: cada preço conta uma vez por dia.
  const unicos = [...new Map(precos.map((p) => [`${dia(p.em)} ${p.preco}`, p])).values()].sort((a, b) => a.preco - b.preco);
  const menor = unicos[0]!;
  const mediana = unicos[Math.floor((unicos.length - 1) / 2)]!;
  const noLimite = unicos.filter((p) => naFaixa(p.preco, busca));
  const ultima = Math.max(...noLimite.map((p) => p.em));
  const desde = Math.min(...precos.map((p) => p.em));

  return [
    cabecalho,
    "",
    `Menor preço: <b>${formatarPreco(menor.preco)}</b>, em ${dataBr(menor.em)} - ${linkDoPost(menor.canal, menor.post)}`,
    unicos.length >= 5 && `Preço típico: <b>${formatarPreco(mediana.preco)}</b>`,
    noLimite.length
      ? `No seu preço: ${noLimite.length} de ${unicos.length} ${unicos.length === 1 ? "oferta" : "ofertas"}, a última ${haQuanto(agora - ultima)}`
      : `No seu preço: nenhuma de ${unicos.length} ${unicos.length === 1 ? "oferta" : "ofertas"}`,
    "",
    `<i>Preços anunciados nos canais desde ${dataBr(desde)}.</i>`,
  ]
    .filter((l) => l !== false)
    .join("\n");
}

/** Com menos preços que isto, ser "o menor" não diz nada. */
const MINIMO_PARA_COMPARAR = 5;

export interface MenorAnterior {
  preco: number;
  em: number;
}

/** Menor preço registrado, sem contar o próprio post; null se há poucos dados. */
export async function menorAnterior(busca: Pick<Busca, "termo" | "minimo">, canal: string, post: number, db: D1Database): Promise<MenorAnterior | null> {
  const r = await db
    // No SQLite, `em` vem da mesma linha do min().
    .prepare("SELECT count(*) AS total, min(preco) AS preco, em FROM precos WHERE termo = ?1 AND NOT (canal = ?2 AND post = ?3) AND preco >= ?4")
    .bind(busca.termo, canal, post, busca.minimo ?? 0)
    .first<MenorAnterior & { total: number }>();
  return r && r.total >= MINIMO_PARA_COMPARAR ? { preco: r.preco, em: r.em } : null;
}

/** Frase para o aviso quando a oferta iguala ou bate o menor preço; senão, null. */
export function compararComMenor(preco: number, menor: MenorAnterior | null): string | null {
  if (!menor || preco > menor.preco) return null;
  return preco < menor.preco
    ? `<b>Menor preço já registrado</b> (antes: ${formatarPreco(menor.preco)}, em ${dataBr(menor.em)})`
    : `Igual ao menor preço já registrado, de ${dataBr(menor.em)}`;
}

/** Avisa quando o preço pedido está longe do que os canais anunciam. */
export function sugerirPreco(busca: Busca, precos: number[]): string | null {
  if (precos.length < MINIMO_PARA_COMPARAR || precos.some((p) => naFaixa(p, busca))) return null;
  const tipico = [...precos].sort((a, b) => a - b)[Math.floor((precos.length - 1) / 2)]!;
  if (busca.maximo >= tipico * 0.7) return null;
  return `O preço típico é <b>${formatarPreco(tipico)}</b>. Com ${formatarPreco(busca.maximo)}, talvez nunca apareça.`;
}

/** Resumo do produto pelo número da lista ou nome; null se não for acompanhado. */
export async function consultarPrecos(alvo: string, db: D1Database): Promise<string | null> {
  const busca = await db
    .prepare("SELECT termo, minimo, maximo FROM buscas WHERE termo = ?1 OR CAST(id AS TEXT) = ?1")
    .bind(alvo.toLowerCase())
    .first<Busca>();
  if (!busca) return null;
  const { results } = await db.prepare("SELECT * FROM precos WHERE termo = ?1 LIMIT 3000").bind(busca.termo).all<Preco>();
  return resumirPrecos(busca, results, Math.floor(Date.now() / 1000));
}
