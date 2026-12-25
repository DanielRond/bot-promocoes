import { AVISO_EXEMPLO } from "./avisos.ts";
import { formatarPreco, lerPreco } from "./dinheiro.ts";
import { escapar, type Mensagem } from "./telegram.ts";

export type Comando =
  | { tipo: "buscar"; termo: string; maximo: number }
  | { tipo: "remover"; alvo: string }
  | { tipo: "listar" }
  | { tipo: "exemplo" }
  | { tipo: "ajuda"; erro?: string };

const MAX_BUSCAS = 20;

const AJUDA = `<b>Como funciona</b>
Você diz o produto e o preço máximo. Eu leio os canais de promoção a cada 5 minutos e aviso quando aparecer.

<b>Acompanhar um produto</b>
<code>/buscar galaxy a36 1100</code>

<b>Ignorar versões que você não quer</b>
<code>/buscar iphone 15 -pro -plus 3500</code>

<b>Mudar o preço</b>
Use /buscar de novo, com o mesmo nome.

<b>Outros comandos</b>
/listar - produtos acompanhados
/remover 1 - para de acompanhar (número ou nome)
/exemplo - mostra como é um aviso`;

const EXEMPLO_BUSCAR = "Exemplo: <code>/buscar galaxy a36 1100</code>";

export function interpretar(texto: string): Comando {
  const [primeira = "", ...resto] = texto.trim().split(/\s+/);
  const comando = primeira.toLowerCase().replace(/@.*$/, "");

  switch (comando) {
    case "/buscar": {
      const maximo = lerPreco(resto.pop() ?? "");
      if (/^r\$$/i.test(resto.at(-1) ?? "")) resto.pop();
      const termo = resto.join(" ").toLowerCase();
      if (!maximo) return { tipo: "ajuda", erro: `Faltou o preço no fim.\n${EXEMPLO_BUSCAR}` };
      if (!resto.some((p) => /^[\p{L}\p{N}]/u.test(p)) || termo.length < 2) {
        return { tipo: "ajuda", erro: `Faltou o produto.\n${EXEMPLO_BUSCAR}` };
      }
      if (termo.length > 80) return { tipo: "ajuda", erro: "O nome do produto está longo demais (máximo de 80 letras)." };
      return { tipo: "buscar", termo, maximo };
    }
    case "/remover": {
      const alvo = resto.join(" ").toLowerCase();
      return alvo ? { tipo: "remover", alvo } : { tipo: "ajuda", erro: "Diga qual remover, pelo número ou nome.\nExemplo: <code>/remover 1</code>" };
    }
    case "/listar":
      return { tipo: "listar" };
    case "/exemplo":
      return { tipo: "exemplo" };
    default:
      return { tipo: "ajuda" };
  }
}

async function listar(db: D1Database): Promise<string> {
  const { results } = await db
    .prepare("SELECT id, termo, maximo FROM buscas ORDER BY id")
    .all<{ id: number; termo: string; maximo: number }>();
  if (!results.length) return `Nenhum produto na lista.\n${EXEMPLO_BUSCAR}`;
  const itens = results.map((b) => `${b.id}. <b>${escapar(b.termo)}</b>\n    até ${formatarPreco(b.maximo)}`);
  return `<b>Produtos acompanhados</b>\n\n${itens.join("\n")}\n\nPara tirar um: /remover e o número.`;
}

/** Executa o comando e devolve a resposta para o dono. */
export async function executar(texto: string, db: D1Database): Promise<Mensagem> {
  const c = interpretar(texto);
  return c.tipo === "exemplo" ? AVISO_EXEMPLO : { html: await responder(c, db) };
}

async function responder(c: Exclude<Comando, { tipo: "exemplo" }>, db: D1Database): Promise<string> {
  switch (c.tipo) {
    case "ajuda":
      return c.erro ?? AJUDA;
    case "listar":
      return listar(db);
    case "buscar": {
      const { meta } = await db
        .prepare(
          `INSERT INTO buscas (termo, maximo)
           SELECT ?1, ?2 WHERE (SELECT count(*) FROM buscas WHERE termo <> ?1) < ?3
           ON CONFLICT (termo) DO UPDATE SET maximo = excluded.maximo`,
        )
        .bind(c.termo, c.maximo, MAX_BUSCAS)
        .run();
      if (!meta.changes) return `O limite é de ${MAX_BUSCAS} produtos. Remova algum com /remover.`;
      return `Acompanhando <b>${escapar(c.termo)}</b> até <b>${formatarPreco(c.maximo)}</b>.\nAviso assim que aparecer um post novo.`;
    }
    case "remover": {
      const removida = await db
        .prepare("DELETE FROM buscas WHERE termo = ?1 OR CAST(id AS TEXT) = ?1 RETURNING termo")
        .bind(c.alvo)
        .first<{ termo: string }>();
      return removida ? `Parei de acompanhar <b>${escapar(removida.termo)}</b>.` : `Não achei "${escapar(c.alvo)}". Veja a lista com /listar.`;
    }
  }
}
