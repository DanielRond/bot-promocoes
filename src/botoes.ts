/** Botões que respondem no próprio bot. */
import { gravarConfig } from "./config.ts";
import { comandoPara, descreverFaixa, formatarPreco, type Faixa } from "./dinheiro.ts";
import { escapar, type Botao, type Mensagem } from "./telegram.ts";

/**
 * Identifica o produto dentro do botão, que só aceita 64 bytes. Não usa o id da
 * lista: ele pode ser reaproveitado, e um aviso antigo removeria outro produto.
 */
export function chaveDoTermo(termo: string): string {
  let h = 0xcbf29ce484222325n;
  for (const b of new TextEncoder().encode(termo)) h = BigInt.asUintN(64, (h ^ BigInt(b)) * 0x100000001b3n);
  return h.toString(36);
}

export const botaoMudarPreco = (termo: string): Botao => ({ text: "Mudar preço", callback_data: `preco:${chaveDoTermo(termo)}` });
/** Pergunta de qual produto; tratado em src/index.ts como /mudarpreco. */
export const MUDAR_ALGUM = "mudar";

export const botaoComprei = (termo: string): Botao => ({ text: "Já comprei", callback_data: `comprei:${chaveDoTermo(termo)}` });
export const botaoUsar = (termo: string, preco: number): Botao => ({
  text: `Usar ${formatarPreco(preco)}`, callback_data: `usar:${chaveDoTermo(termo)}:${preco}`, style: "primary",
});
/** Só abre a busca: os canais não dizem o preço normal, e ler a loja pesaria demais e quebraria fácil. */
export const botaoPrecoNormal = (termo: string): Botao => ({
  text: "Ver preço normal na Amazon",
  url: `https://www.amazon.com.br/s?k=${encodeURIComponent(termo.split(/\s+/).filter((p) => !p.startsWith("-")).join(" "))}`,
});
export const botaoResumo = (ligar: boolean): Botao => ({
  text: ligar ? "Receber aos domingos" : "Parar de receber aos domingos",
  callback_data: `resumo:${ligar ? "sim" : "nao"}`,
});

export async function tocar(dado: string, db: D1Database): Promise<Mensagem> {
  const [acao, valor = "", extra = ""] = dado.split(":");
  if (acao === "exemplo") return { html: "Este é só um exemplo. Nos avisos de verdade, o botão funciona." };
  if (acao === "resumo") {
    await gravarConfig("resumo", valor === "sim" ? "sim" : "nao", db);
    return { html: valor === "sim" ? "Certo, mando o resumo aos domingos." : "Certo, não mando mais o resumo. Para ver quando quiser: /resumo" };
  }

  const { results } = await db.prepare("SELECT termo, minimo, maximo FROM buscas").all<{ termo: string } & Faixa>();
  const busca = results.find((b) => chaveDoTermo(b.termo) === valor);
  if (!busca) return { html: "Esse produto não está mais na sua lista. Veja com /listar." };

  if (acao === "preco") {
    await db
      .prepare("INSERT OR REPLACE INTO conversa (id, passo, termo, em) VALUES (1, 'preco', ?1, unixepoch())")
      .bind(busca.termo)
      .run();
    return { html: `Quanto quer pagar em <b>${escapar(busca.termo)}</b>?\nMande o máximo, como <code>1100</code>, ou uma faixa, como <code>900 a 1100</code>.\n\nPara desistir: /cancelar` };
  }
  if (acao === "usar" && Number.isSafeInteger(Number(extra)) && Number(extra) > 0) {
    const faixa = { minimo: busca.minimo, maximo: Number(extra) };
    await db.prepare("UPDATE buscas SET maximo = ?1 WHERE termo = ?2").bind(faixa.maximo, busca.termo).run();
    return { html: `Pronto. Acompanhando <b>${escapar(busca.termo)}</b> <b>${descreverFaixa(faixa)}</b>.` };
  }
  if (acao === "comprei") {
    await db.prepare("DELETE FROM buscas WHERE termo = ?1").bind(busca.termo).run();
    return {
      html: `Boa compra! Parei de acompanhar <b>${escapar(busca.termo)}</b>.\n\nTocou sem querer? Mande:\n<code>${escapar(comandoPara(busca.termo, busca))}</code>`,
    };
  }
  return { html: "Não reconheci esse botão." };
}
