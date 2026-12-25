import { formatarPreco, lerPreco } from "./dinheiro.ts";

export type Comando =
  | { tipo: "buscar"; termo: string; maximo: number }
  | { tipo: "remover"; alvo: string }
  | { tipo: "listar" }
  | { tipo: "ajuda"; erro?: string };

const MAX_BUSCAS = 20;

const AJUDA = `Eu aviso quando um produto aparecer nos canais até o preço que você definir.

/buscar galaxy a36 1100 - acompanha um produto até R$ 1.100
/buscar iphone 15 -pro -plus 3500 - ignora posts com "pro" ou "plus"
/listar - mostra o que estou acompanhando
/remover 1 - para de acompanhar (número da lista ou nome)

Para mudar o preço, use /buscar de novo com o mesmo nome.`;

export function interpretar(texto: string): Comando {
  const [primeira = "", ...resto] = texto.trim().split(/\s+/);
  const comando = primeira.toLowerCase().replace(/@.*$/, "");

  switch (comando) {
    case "/buscar": {
      const maximo = lerPreco(resto.pop() ?? "");
      if (/^r\$$/i.test(resto.at(-1) ?? "")) resto.pop();
      const termo = resto.join(" ").toLowerCase();
      if (!maximo) return { tipo: "ajuda", erro: "Faltou o preço no fim. Exemplo: /buscar galaxy a36 1100" };
      if (!resto.some((p) => /^[\p{L}\p{N}]/u.test(p)) || termo.length < 2) {
        return { tipo: "ajuda", erro: "Faltou o produto. Exemplo: /buscar galaxy a36 1100" };
      }
      if (termo.length > 80) return { tipo: "ajuda", erro: "O nome do produto está longo demais (máximo de 80 letras)." };
      return { tipo: "buscar", termo, maximo };
    }
    case "/remover": {
      const alvo = resto.join(" ").toLowerCase();
      return alvo ? { tipo: "remover", alvo } : { tipo: "ajuda", erro: "Diga qual remover. Exemplo: /remover 1" };
    }
    case "/listar":
      return { tipo: "listar" };
    default:
      return { tipo: "ajuda" };
  }
}

async function listar(db: D1Database): Promise<string> {
  const { results } = await db
    .prepare("SELECT id, termo, maximo FROM buscas ORDER BY id")
    .all<{ id: number; termo: string; maximo: number }>();
  if (!results.length) return "Nenhum produto ainda. Exemplo: /buscar galaxy a36 1100";
  return "Acompanhando:\n\n" + results.map((b) => `${b.id}. ${b.termo} - até ${formatarPreco(b.maximo)}`).join("\n");
}

/** Executa o comando e devolve a resposta para o dono. */
export async function executar(texto: string, db: D1Database): Promise<string> {
  const c = interpretar(texto);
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
      return `Certo! Aviso quando "${c.termo}" aparecer por até ${formatarPreco(c.maximo)}.`;
    }
    case "remover": {
      const removida = await db
        .prepare("DELETE FROM buscas WHERE termo = ?1 OR CAST(id AS TEXT) = ?1 RETURNING termo")
        .bind(c.alvo)
        .first<{ termo: string }>();
      return removida ? `Parei de acompanhar "${removida.termo}".` : `Não achei "${c.alvo}". Veja a lista com /listar.`;
    }
  }
}
