import { AVISO_EXEMPLO } from "./avisos.ts";
import { adicionarCanal, listarCanais, removerCanal } from "./canais.ts";
import { formatarPreco, lerPreco } from "./dinheiro.ts";
import { buscarNoHistorico, resumir } from "./historico.ts";
import { escapar, type Mensagem } from "./telegram.ts";

type Passo = "produto" | "preco" | "remover" | "adicionarcanal" | "removercanal";

export type Comando =
  | { tipo: "buscar"; termo: string; maximo: number }
  | { tipo: "remover" | "adicionarcanal" | "removercanal"; alvo: string }
  | { tipo: "perguntar"; passo: Passo; termo?: string; erro?: string }
  | { tipo: "exemplo" }
  | { tipo: "listar" | "canais" | "cancelar" | "ajuda" };

const MAX_BUSCAS = 20;

const AJUDA = `<b>Como funciona</b>
Você diz o produto e o preço máximo. Eu leio os canais de promoção a cada 5 minutos e aviso quando aparecer.

<b>Acompanhar um produto</b>
Toque em /buscar e responda às perguntas, ou mande tudo de uma vez:
<code>/buscar galaxy a36 1100</code>

<b>Ignorar versões que você não quer</b>
<code>/buscar iphone 15 -pro -plus 3500</code>

<b>Mudar o preço</b>
Use /buscar de novo, com o mesmo nome.

<b>Outros comandos</b>
/listar - produtos acompanhados
/remover 1 - para de acompanhar (número ou nome)
/exemplo - mostra como é um aviso

<b>Canais</b>
/canais - lista os canais que eu leio
/adicionarcanal e /removercanal - mudam essa lista`;

const EXEMPLO_BUSCAR = "Exemplo: <code>/buscar galaxy a36 1100</code>";

/** Depois disto, uma resposta solta não é mais tratada como parte da conversa. */
const CONVERSA_EXPIRA_S = 3600;

const PERGUNTAS: Record<Exclude<Passo, "preco">, string> = {
  produto: "Qual produto você quer acompanhar?\nExemplo: <code>galaxy a36</code>",
  remover: "Qual você quer remover? Mande o número ou o nome.",
  adicionarcanal: "Qual canal? Mande o nome ou o link.\nExemplo: <code>t.me/pelandobr</code>",
  removercanal: "Qual canal você quer tirar? Mande o nome.",
};

function comProduto(texto: string, maximo: number | null): Comando {
  const termo = texto.trim().split(/\s+/).join(" ").toLowerCase();
  if (termo.length < 2 || !termo.split(" ").some((p) => /^[\p{L}\p{N}]/u.test(p))) return { tipo: "perguntar", passo: "produto" };
  if (termo.length > 80) return { tipo: "perguntar", passo: "produto", erro: "Esse nome está longo demais (máximo de 80 letras)." };
  return maximo ? { tipo: "buscar", termo, maximo } : { tipo: "perguntar", passo: "preco", termo };
}

export function interpretar(texto: string): Comando {
  const [primeira = "", ...resto] = texto.trim().split(/\s+/);
  const comando = primeira.toLowerCase().replace(/@.*$/, "");

  switch (comando) {
    case "/buscar": {
      const maximo = resto.length > 1 ? lerPreco(resto.at(-1)!) : null;
      if (maximo) {
        resto.pop();
        if (/^r\$$/i.test(resto.at(-1) ?? "")) resto.pop();
      }
      return comProduto(resto.join(" "), maximo);
    }
    case "/remover":
    case "/adicionarcanal":
    case "/removercanal": {
      const tipo = comando.slice(1) as "remover" | "adicionarcanal" | "removercanal";
      const alvo = resto.join(" ");
      return alvo ? { tipo, alvo } : { tipo: "perguntar", passo: tipo };
    }
    case "/listar":
    case "/canais":
    case "/cancelar":
      return { tipo: comando.slice(1) as "listar" | "canais" | "cancelar" };
    case "/exemplo":
      return { tipo: "exemplo" };
    default:
      return { tipo: "ajuda" };
  }
}

/** Interpreta a resposta a uma pergunta do bot. */
export function continuar(passo: Passo, termo: string | null, texto: string): Comando {
  if (passo === "produto") return comProduto(texto, null);
  if (passo !== "preco") return { tipo: passo, alvo: texto.trim() };
  const maximo = lerPreco(texto);
  return maximo && termo
    ? { tipo: "buscar", termo, maximo }
    : { tipo: "perguntar", passo, termo: termo ?? "", erro: "Não entendi o preço. Mande só o número, como <code>1100</code>." };
}

async function listar(db: D1Database): Promise<string> {
  const { results } = await db
    .prepare("SELECT id, termo, maximo FROM buscas ORDER BY id")
    .all<{ id: number; termo: string; maximo: number }>();
  if (!results.length) return `Nenhum produto na lista.\n${EXEMPLO_BUSCAR}`;
  const itens = results.map((b) => `${b.id}. <b>${escapar(b.termo)}</b>\n    até ${formatarPreco(b.maximo)}`);
  return `<b>Produtos acompanhados</b>\n\n${itens.join("\n")}`;
}

/** Executa a mensagem do dono e devolve a resposta. */
export async function executar(texto: string, db: D1Database): Promise<Mensagem> {
  const agora = Math.floor(Date.now() / 1000);
  const conversa = await db
    .prepare("DELETE FROM conversa RETURNING passo, termo, em")
    .first<{ passo: Passo; termo: string | null; em: number }>();
  const responde = conversa && !texto.startsWith("/") && agora - conversa.em < CONVERSA_EXPIRA_S;
  const c = responde ? continuar(conversa.passo, conversa.termo, texto) : interpretar(texto);

  if (c.tipo === "exemplo") return AVISO_EXEMPLO;
  if (c.tipo === "perguntar") {
    await db
      .prepare("INSERT OR REPLACE INTO conversa (id, passo, termo, em) VALUES (1, ?1, ?2, ?3)")
      .bind(c.passo, c.termo ?? null, agora)
      .run();
    if (c.erro) return { html: c.erro };
    if (c.passo === "preco") return { html: `Até quanto quer pagar em <b>${escapar(c.termo ?? "")}</b>?\nExemplo: <code>1100</code>` };
    const lista = c.passo === "remover" ? `${await listar(db)}\n\n` : c.passo === "removercanal" ? `${await listarCanais(db)}\n\n` : "";
    return { html: lista + PERGUNTAS[c.passo] + "\n\nPara desistir: /cancelar" };
  }
  return { html: await responder(c, db, conversa !== null) };
}

async function responder(
  c: Exclude<Comando, { tipo: "exemplo" } | { tipo: "perguntar" }>,
  db: D1Database,
  haviaConversa: boolean,
): Promise<string> {
  switch (c.tipo) {
    case "ajuda":
      return AJUDA;
    case "cancelar":
      return haviaConversa ? "Cancelado." : "Não havia nada em andamento.";
    case "listar":
      return listar(db);
    case "canais":
      return listarCanais(db);
    case "adicionarcanal":
      return adicionarCanal(c.alvo, db);
    case "removercanal":
      return removerCanal(c.alvo, db);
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
      const confirmacao = `Acompanhando <b>${escapar(c.termo)}</b> até <b>${formatarPreco(c.maximo)}</b>.\nAviso assim que aparecer um post novo.`;
      try {
        return `${confirmacao}\n\n${resumir(await buscarNoHistorico(c, db), c.maximo, Math.floor(Date.now() / 1000))}`;
      } catch (e) {
        // A busca já foi salva: falha no histórico não pode parecer que ela falhou.
        console.error("Falha no histórico:", e);
        return confirmacao;
      }
    }
    case "remover": {
      const removida = await db
        .prepare("DELETE FROM buscas WHERE termo = ?1 OR CAST(id AS TEXT) = ?1 RETURNING termo")
        .bind(c.alvo.toLowerCase())
        .first<{ termo: string }>();
      return removida ? `Parei de acompanhar <b>${escapar(removida.termo)}</b>.` : `Não achei "${escapar(c.alvo)}". Veja a lista com /listar.`;
    }
  }
}
