/** Resumo da semana: o menor preço de cada produto. Aos domingos ou pelo /resumo. */
import { botaoResumo } from "./botoes.ts";
import { gravarConfig, lerConfig } from "./config.ts";
import { descreverFaixa, formatarPreco, naFaixa, type Faixa } from "./dinheiro.ts";
import { dataBr, inicioDoDia } from "./precos.ts";
import { enviar, escapar, linkDoPost, type Mensagem } from "./telegram.ts";

const SEMANA_S = 7 * 86400;
const HORA = 10;

interface Linha extends Faixa {
  termo: string;
  /** Null se nada apareceu na semana. */
  preco: number | null;
  canal: string;
  post: number;
}

/** Domingo, a partir das 10h de Brasília, se ainda não foi enviado hoje. */
export function horaDoResumo(agora: number, config: Map<string, string>): boolean {
  const inicio = inicioDoDia(agora);
  return (
    config.get("resumo") !== "nao" &&
    new Date(inicio * 1000).getUTCDay() === 0 &&
    agora - inicio >= HORA * 3600 &&
    config.get("resumo_enviado") !== dataBr(agora)
  );
}

export function montarResumo(linhas: Linha[], ligado: boolean): Mensagem {
  if (!linhas.length) return { html: "Nenhum produto na lista. Mande /buscar para acompanhar um." };
  const itens = linhas.map((l) => {
    const nome = `<b>${escapar(l.termo)}</b>, ${descreverFaixa(l)}`;
    if (l.preco === null) return `${nome}\nNão apareceu nesta semana`;
    return `${nome}\n${formatarPreco(l.preco)}${naFaixa(l.preco, l) ? ", <b>no seu preço</b>" : ""} - ${linkDoPost(l.canal, l.post)}`;
  });
  return {
    html: `<b>Menores preços dos últimos 7 dias</b>\n\n${itens.join("\n\n")}\n\n<i>As ofertas podem já ter acabado.</i>`,
    botoes: [[botaoResumo(!ligado)]],
  };
}

export async function consultarResumo(db: D1Database): Promise<Mensagem> {
  const [config, { results }] = await Promise.all([
    lerConfig(db),
    db
      .prepare(
        // No SQLite, `canal` e `post` vêm da mesma linha do min().
        `SELECT b.termo, b.minimo, b.maximo, min(p.preco) AS preco, p.canal, p.post
         FROM buscas b LEFT JOIN precos p ON p.termo = b.termo AND p.em >= unixepoch() - ?1 AND p.preco >= b.minimo
         GROUP BY b.id ORDER BY b.id`,
      )
      .bind(SEMANA_S)
      .all<Linha>(),
  ]);
  return montarResumo(results, config.get("resumo") !== "nao");
}

export async function enviarResumo(agora: number, db: D1Database, token: string, dono: string): Promise<void> {
  const r = await consultarResumo(db);
  // Sem produtos não há resumo, mas marca o dia para não consultar de novo.
  if (r.botoes) await enviar(token, dono, r);
  await gravarConfig("resumo_enviado", dataBr(agora), db);
}
