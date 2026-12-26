import { botaoMudarPreco, botaoPrecoNormal } from "./botoes.ts";
import { descreverFaixa, formatarPreco, naFaixa } from "./dinheiro.ts";
import { haQuanto } from "./historico.ts";
import type { Busca, Oferta } from "./oferta.ts";
import { escapar, linkDoPost, type Mensagem } from "./telegram.ts";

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

  const unicos = semRepetir(precos);
  const faixa = faixaDePromocao(unicos);
  const menor = unicos[0]!;
  const noLimite = unicos.filter((p) => naFaixa(p.preco, busca));
  const ultima = Math.max(...noLimite.map((p) => p.em));
  const desde = Math.min(...precos.map((p) => p.em));

  return [
    cabecalho,
    "",
    `Menor preço: <b>${formatarPreco(menor.preco)}</b>, em ${dataBr(menor.em)} - ${linkDoPost(menor.canal, menor.post)}`,
    faixa !== null && descreverPromocao(faixa),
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

/** Vários canais postam a mesma oferta: cada preço conta uma vez por dia. Do menor ao maior. */
const semRepetir = (precos: Preco[]) =>
  [...new Map(precos.map((p) => [`${dia(p.em)} ${p.preco}`, p])).values()].sort((a, b) => a.preco - b.preco);

/**
 * Entre quanto o produto costuma sair em promoção, sem os extremos. Os canais só
 * publicam ofertas: isto não é o preço normal, e o "De R$" dos posts é inflado.
 */
function faixaDePromocao(ordenados: Preco[]): { de: number; ate: number } | null {
  if (ordenados.length < MINIMO_PARA_COMPARAR) return null;
  const em = (fracao: number) => ordenados[Math.floor((ordenados.length - 1) * fracao)]!.preco;
  return { de: em(0.25), ate: em(0.9) };
}

const descreverPromocao = (f: { de: number; ate: number }) =>
  `Em promoção, costuma sair por: <b>${f.de === f.ate ? formatarPreco(f.de) : `${formatarPreco(f.de)} a ${formatarPreco(f.ate)}`}</b>`;

/** Avisa quando o preço pedido está longe do que os canais anunciam. `usar` é um limite que pega quase toda oferta. */
export function sugerirPreco(busca: Busca, precos: Preco[]): { html: string; usar: number } | null {
  const ordenados = semRepetir(precos);
  const faixa = faixaDePromocao(ordenados);
  if (!faixa || busca.maximo >= faixa.de * 0.75 || ordenados.some((p) => naFaixa(p.preco, busca))) return null;
  return {
    html:
      `Com ${formatarPreco(busca.maximo)}, talvez nunca apareça.\n\n${descreverPromocao(faixa)}\n` +
      `Menor já visto: <b>${formatarPreco(ordenados[0]!.preco)}</b>`,
    usar: Math.ceil(faixa.ate / 100) * 100,
  };
}

/** Resumo do produto pelo número da lista ou nome; null se não for acompanhado. */
export async function consultarPrecos(alvo: string, db: D1Database): Promise<Mensagem | null> {
  const busca = await db
    .prepare("SELECT termo, minimo, maximo FROM buscas WHERE termo = ?1 OR CAST(id AS TEXT) = ?1")
    .bind(alvo.toLowerCase())
    .first<Busca>();
  if (!busca) return null;
  const { results } = await db.prepare("SELECT * FROM precos WHERE termo = ?1 LIMIT 3000").bind(busca.termo).all<Preco>();
  return { html: resumirPrecos(busca, results, Math.floor(Date.now() / 1000)), botoes: [[botaoPrecoNormal(busca.termo)], [botaoMudarPreco(busca.termo)]] };
}
