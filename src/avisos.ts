import { botaoComprei, botaoMudarPreco } from "./botoes.ts";
import { formatarPreco } from "./dinheiro.ts";
import type { Oferta } from "./oferta.ts";
import { compararComMenor, confiavel, menorAnterior, type MenorAnterior } from "./precos.ts";
import { enviar, escapar, type Botao, type Mensagem } from "./telegram.ts";

export interface Achado extends Oferta {
  termo: string;
  /** Faixa da busca, em centavos. */
  minimo?: number;
  maximo: number;
  canal: string;
  /** ID do post no canal. */
  id: number;
  /** Endereço do post no canal. */
  post: string;
}

const REPETIR_APOS_S = 24 * 3600;

/** "galaxy a36 -pro" vira "Galaxy A36". */
export const nomeDoProduto = (termo: string) =>
  termo
    .split(/\s+/)
    .filter((p) => !p.startsWith("-"))
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");

export function montarAviso(a: Achado, menor: MenorAnterior | null = null): Mensagem {
  const folga = a.maximo - a.preco;
  const linhas = [
    `<b>${escapar(nomeDoProduto(a.termo))}</b>`,
    `<b>${formatarPreco(a.preco)}</b>${a.pix ? " no Pix" : ""}`,
    folga > 0 ? `${formatarPreco(folga)} abaixo do seu limite` : "No seu limite",
    confiavel(a) && compararComMenor(a.preco, menor),
    "",
    a.cupom && `Cupom: <code>${escapar(a.cupom)}</code>`,
    `Canal: @${a.canal}`,
    a.ressalvas.length > 0 && `\n<i>Confira antes de comprar: ${escapar(a.ressalvas.join("; "))}.</i>`,
  ];

  const principais: Botao[] = [];
  if (a.link && URL.canParse(a.link)) principais.push({ text: "Ver oferta", url: a.link, style: "success" });
  if (a.cupom) principais.push({ text: "Copiar cupom", copy_text: { text: a.cupom }, style: "primary" });

  return {
    html: linhas.filter((l) => typeof l === "string").join("\n"),
    botoes: [principais, [{ text: "Abrir post no canal", url: a.post }], [botaoComprei(a.termo), botaoMudarPreco(a.termo)]].filter((l) => l.length),
    previa: a.post,
  };
}

const exemplo = montarAviso({
  termo: "galaxy a36",
  maximo: 110000,
  preco: 99900,
  pix: true,
  cupom: "EXEMPLO10",
  link: "https://t.me/pelandobr/106519",
  canal: "pelandobr",
  id: 106519,
  post: "https://t.me/pelandobr/106519",
  ressalvas: [],
}, { preco: 104900, em: Date.UTC(2026, 10, 10, 15) / 1000 });

/** Os botões do exemplo não podem mexer em um "galaxy a36" que a pessoa acompanhe de verdade. */
export const AVISO_EXEMPLO: Mensagem = {
  ...exemplo,
  botoes: exemplo.botoes!.map((l) => l.map((b) => (b.callback_data ? { ...b, callback_data: "exemplo" } : b))),
};

/** Avisa o dono, a não ser que o mesmo produto e preço já tenham sido avisados em 24 h. */
export async function avisar(a: Achado, db: D1Database, token: string, dono: string): Promise<boolean> {
  const agora = Math.floor(Date.now() / 1000);
  const novo = await db
    .prepare(
      `INSERT INTO avisos (termo, preco, em) VALUES (?1, ?2, ?3)
       ON CONFLICT (termo, preco) DO UPDATE SET em = excluded.em WHERE em <= ?3 - ?4
       RETURNING em`,
    )
    .bind(a.termo, a.preco, agora, REPETIR_APOS_S)
    .first();
  if (!novo) return false;

  // Complemento do aviso: se a consulta falhar, o aviso sai sem ele.
  const menor = await menorAnterior(a, a.canal, a.id, db).catch((e) => {
    console.error("Falha ao comparar preços:", e);
    return null;
  });
  try {
    await enviar(token, dono, montarAviso(a, menor));
  } catch (e) {
    // Libera para a próxima leitura tentar de novo.
    await db.prepare("DELETE FROM avisos WHERE termo = ?1 AND preco = ?2").bind(a.termo, a.preco).run();
    throw e;
  }
  return true;
}
