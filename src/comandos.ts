import { AVISO_EXEMPLO } from "./avisos.ts";
import { adicionarCanal, listarCanais, removerCanal } from "./canais.ts";
import { descreverFaixa, separarDoisNumeros, separarFaixa, type Faixa } from "./dinheiro.ts";
import { buscarNoHistorico, resumir, type Encontrada } from "./historico.ts";
import { botaoMudarPreco, botaoPrecoNormal, botaoUsar, MUDAR_ALGUM } from "./botoes.ts";
import { confiavel, consultarPrecos, guardarPrecos, sugerirPreco, type Preco } from "./precos.ts";
import { consultarResumo } from "./resumo.ts";
import { consultarStatus } from "./status.ts";
import { escapar, type Mensagem } from "./telegram.ts";

type Passo = "produto" | "preco" | "duvida" | "mudarpreco" | "precos" | "remover" | "adicionarcanal" | "removercanal";

export type Comando =
  | ({ tipo: "buscar"; termo: string } & Faixa)
  | { tipo: "mudarpreco"; alvo: string }
  | { tipo: "precos" | "remover" | "adicionarcanal" | "removercanal"; alvo: string }
  | { tipo: "perguntar"; passo: Passo; termo?: string; erro?: string }
  | { tipo: "exemplo" }
  | { tipo: "listar" | "atualizar" | "canais" | "status" | "resumo" | "cancelar" | "ajuda" };

const MAX_BUSCAS = 20;

const AJUDA = `<b>Como funciona</b>
Você diz o produto e o preço máximo. Eu leio os canais de promoção a cada 5 minutos e aviso quando aparecer.

<b>Acompanhar um produto</b>
Toque em /buscar e responda às perguntas, ou mande tudo de uma vez:
<code>/buscar galaxy a36 1100</code>

<b>Definir preço mínimo e máximo</b>
<code>/buscar galaxy a36 900 a 1100</code>

<b>Ignorar versões que você não quer</b>
<code>/buscar iphone 15 -pro -plus 3500</code>

<b>Mudar o preço</b>
Toque em /mudarpreco, ou mande tudo de uma vez, com o número ou o nome:
<code>/mudarpreco 1 900 a 1100</code>

<b>Outros comandos</b>
/listar - produtos acompanhados
/atualizar - refaz a busca de todos os produtos
/precos 1 - menor preço e faixa de promoção (número ou nome)
/resumo - menores preços da semana
/remover 1 - para de acompanhar (número ou nome)
/status - mostra se está tudo funcionando
/exemplo - mostra como é um aviso

<b>Canais</b>
/canais - lista os canais que eu leio
/adicionarcanal e /removercanal - mudam essa lista`;

const EXEMPLO_BUSCAR = "Exemplo: <code>/buscar galaxy a36 1100</code>";

/** Depois disto, uma resposta solta não é mais tratada como parte da conversa. */
const CONVERSA_EXPIRA_S = 3600;

const PERGUNTAS: Record<Exclude<Passo, "preco" | "duvida">, string> = {
  produto: "Qual produto você quer acompanhar?\nExemplo: <code>galaxy a36</code>",
  mudarpreco: "De qual produto você quer mudar o preço? Mande o número ou o nome.",
  precos: "De qual produto? Mande o número ou o nome.",
  remover: "Qual você quer remover? Mande o número ou o nome.",
  adicionarcanal: "Qual canal? Mande o nome ou o link.\nExemplo: <code>t.me/pelandobr</code>",
  removercanal: "Qual canal você quer tirar? Mande o nome.",
};

function comProduto(texto: string, faixa: Faixa | null): Comando {
  const termo = texto.trim().split(/\s+/).join(" ").toLowerCase();
  if (termo.length < 2 || !termo.split(" ").some((p) => /^[\p{L}\p{N}]/u.test(p))) return { tipo: "perguntar", passo: "produto" };
  if (termo.length > 80) return { tipo: "perguntar", passo: "produto", erro: "Esse nome está longo demais (máximo de 80 letras)." };
  return faixa ? { tipo: "buscar", termo, ...faixa } : { tipo: "perguntar", passo: "preco", termo };
}

/** As duas leituras de "capacitor 100 1": faixa de preço, ou número no nome. Null se não há dúvida. */
function leituras(texto: string): Extract<Comando, { tipo: "buscar" }>[] | null {
  const dois = separarDoisNumeros(texto);
  if (!dois?.resto) return null;
  const opcoes = [comProduto(dois.resto, dois.faixa), comProduto(dois.nome, { minimo: 0, maximo: dois.maximo })].filter((c) => c.tipo === "buscar");
  return opcoes.length === 2 ? opcoes : null;
}

export function interpretar(texto: string): Comando {
  const [primeira = "", ...resto] = texto.trim().split(/\s+/);
  const comando = primeira.toLowerCase().replace(/@.*$/, "");

  switch (comando) {
    case "/buscar": {
      const tudo = resto.join(" ");
      if (leituras(tudo)) return { tipo: "perguntar", passo: "duvida", termo: tudo };
      const s = separarFaixa(tudo);
      return s?.resto ? comProduto(s.resto, s.faixa) : comProduto(s?.faixa.minimo ? "" : tudo, null);
    }
    case "/mudarpreco":
    case "/precos":
    case "/remover":
    case "/adicionarcanal":
    case "/removercanal": {
      const tipo = comando.slice(1) as "mudarpreco" | "precos" | "remover" | "adicionarcanal" | "removercanal";
      const alvo = resto.join(" ");
      return alvo ? { tipo, alvo } : { tipo: "perguntar", passo: tipo };
    }
    case "/listar":
    case "/canais":
    case "/status":
    case "/resumo":
    case "/cancelar":
      return { tipo: comando.slice(1) as "listar" | "canais" | "status" | "resumo" | "cancelar" };
    case "/atualizar":
    case "/refresh":
      return { tipo: "atualizar" };
    case "/exemplo":
      return { tipo: "exemplo" };
    default:
      return { tipo: "ajuda" };
  }
}

/** Interpreta a resposta a uma pergunta do bot. */
export function continuar(passo: Passo, termo: string | null, texto: string): Comando {
  if (passo === "produto") return comProduto(texto, null);
  if (passo === "duvida") {
    const escolhida = leituras(termo ?? "")?.[Number(texto.trim()) - 1];
    return escolhida ?? { tipo: "perguntar", passo, termo: termo ?? "", erro: "Responda só com 1 ou 2. Para desistir: /cancelar" };
  }
  if (passo !== "preco") return { tipo: passo, alvo: texto.trim() };
  // Aqui só se espera preço: dois números são uma faixa.
  const dois = separarDoisNumeros(texto);
  const s = dois?.resto === "" ? dois : separarFaixa(texto);
  return s && !s.resto && termo
    ? { tipo: "buscar", termo, ...s.faixa }
    : { tipo: "perguntar", passo, termo: termo ?? "", erro: "Não entendi o preço. Mande o máximo, como <code>1100</code>, ou uma faixa, como <code>900 a 1100</code>." };
}

/** Acha o produto da lista em "1", "galaxy a36", "1 1100" ou "iphone 15 900 a 1100". */
async function mudarPreco(alvo: string, db: D1Database): Promise<Extract<Comando, { tipo: "buscar" } | { tipo: "perguntar" }> | null> {
  const { results } = await db.prepare("SELECT id, termo FROM buscas").all<{ id: number; termo: string }>();
  const dois = separarDoisNumeros(alvo);
  const um = separarFaixa(alvo);
  // A lista tira a dúvida entre número do nome e preço: vale a leitura que existe nela.
  const leiturasPossiveis: [string | undefined, Faixa | null][] = [
    [alvo, null],
    [dois?.nome, dois && { minimo: 0, maximo: dois.maximo }],
    [um?.resto, um && um.faixa],
    [dois?.resto, dois && dois.faixa],
  ];
  for (const [nome, faixa] of leiturasPossiveis) {
    const procurado = nome?.trim().split(/\s+/).join(" ").toLowerCase();
    const busca = procurado && results.find((b) => b.termo === procurado || String(b.id) === procurado);
    if (busca) return faixa ? { tipo: "buscar", termo: busca.termo, ...faixa } : { tipo: "perguntar", passo: "preco", termo: busca.termo };
  }
  return null;
}

async function listar(db: D1Database): Promise<string> {
  const { results } = await db
    .prepare("SELECT id, termo, minimo, maximo FROM buscas ORDER BY id")
    .all<{ id: number; termo: string } & Faixa>();
  if (!results.length) return `Nenhum produto na lista.\n${EXEMPLO_BUSCAR}`;
  const itens = results.map((b) => `${b.id}. <b>${escapar(b.termo)}</b>\n    ${descreverFaixa(b)}`);
  return `<b>Produtos acompanhados</b>\n\n${itens.join("\n")}`;
}

const paraGuardar = (termo: string, ofertas: Encontrada[]): Preco[] =>
  ofertas.filter(confiavel).map((o) => ({ termo, canal: o.canal, post: o.id, em: o.em, preco: o.preco }));

/** O Telegram recusa mais de 4096 caracteres. As tags não contam, então sobra folga. */
const MAX_MENSAGEM = 4000;

/** Junta os blocos em tão poucas mensagens quanto couber, sem cortar um produto no meio. */
export function dividir(blocos: string[]): Mensagem[] {
  const mensagens: Mensagem[] = [];
  for (const bloco of blocos) {
    const ultima = mensagens.at(-1);
    if (ultima && ultima.html.length + 2 + bloco.length <= MAX_MENSAGEM) ultima.html += `\n\n${bloco}`;
    else mensagens.push({ html: bloco });
  }
  return mensagens;
}

/** O mesmo que repetir o /buscar de cada produto da lista. */
async function atualizar(db: D1Database): Promise<Mensagem[]> {
  const { results: buscas } = await db
    .prepare("SELECT id, termo, minimo, maximo FROM buscas ORDER BY id")
    .all<{ id: number; termo: string } & Faixa>();
  if (!buscas.length) return [{ html: `Nenhum produto na lista.\n${EXEMPLO_BUSCAR}` }];
  const ofertas = await buscarNoHistorico(buscas, db);
  const precos = buscas.flatMap((b, i) => paraGuardar(b.termo, ofertas[i]!));
  if (precos.length) await guardarPrecos(precos, db).run();
  const agora = Math.floor(Date.now() / 1000);
  return dividir(buscas.map((b, i) => `${b.id}. <b>${escapar(b.termo)}</b>, ${descreverFaixa(b)}\n${resumir(ofertas[i]!, b, agora)}`));
}

/** Executa a mensagem do dono e devolve a resposta, que pode não caber em uma só. */
export async function executar(texto: string, db: D1Database): Promise<Mensagem | Mensagem[]> {
  const agora = Math.floor(Date.now() / 1000);
  const conversa = await db
    .prepare("DELETE FROM conversa RETURNING passo, termo, em")
    .first<{ passo: Passo; termo: string | null; em: number }>();
  const responde = conversa && !texto.startsWith("/") && agora - conversa.em < CONVERSA_EXPIRA_S;
  let c = responde ? continuar(conversa.passo, conversa.termo, texto) : interpretar(texto);
  if (c.tipo === "perguntar" && (c.passo === "precos" || c.passo === "mudarpreco")) {
    // Com um produto só, não há o que perguntar.
    const { results } = await db.prepare("SELECT termo FROM buscas LIMIT 2").all<{ termo: string }>();
    if (results.length === 1) c = { tipo: c.passo, alvo: results[0]!.termo };
    else if (!results.length) c = { tipo: "listar" };
  }
  if (c.tipo === "mudarpreco") {
    const { alvo } = c;
    const mudanca = await mudarPreco(alvo, db);
    if (!mudanca) return { html: `Não achei "${escapar(alvo)}". Veja a lista com /listar.` };
    c = mudanca;
  }

  if (c.tipo === "exemplo") return AVISO_EXEMPLO;
  if (c.tipo === "perguntar") {
    await db
      .prepare("INSERT OR REPLACE INTO conversa (id, passo, termo, em) VALUES (1, ?1, ?2, ?3)")
      .bind(c.passo, c.termo ?? null, agora)
      .run();
    if (c.erro) return { html: c.erro };
    if (c.passo === "duvida") {
      const itens = leituras(c.termo ?? "")!.map((o, i) => `${i + 1}. <b>${escapar(o.termo)}</b>, ${descreverFaixa(o)}`);
      return { html: `Qual destes você quer?\n\n${itens.join("\n")}\n\nResponda 1 ou 2. Para desistir: /cancelar` };
    }
    if (c.passo === "preco") return { html: `Quanto quer pagar em <b>${escapar(c.termo ?? "")}</b>?\nMande o máximo, como <code>1100</code>, ou uma faixa, como <code>900 a 1100</code>.\n\nPara desistir: /cancelar` };
    const lista = c.passo === "remover" || c.passo === "precos" || c.passo === "mudarpreco" ? `${await listar(db)}\n\n` : c.passo === "removercanal" ? `${await listarCanais(db)}\n\n` : "";
    return { html: lista + PERGUNTAS[c.passo] + "\n\nPara desistir: /cancelar" };
  }
  const r = await responder(c, db, conversa !== null);
  return typeof r === "string" ? { html: r } : r;
}

async function responder(
  c: Exclude<Comando, { tipo: "exemplo" } | { tipo: "perguntar" } | { tipo: "mudarpreco" }>,
  db: D1Database,
  haviaConversa: boolean,
): Promise<string | Mensagem | Mensagem[]> {
  switch (c.tipo) {
    case "ajuda":
      return AJUDA;
    case "cancelar":
      return haviaConversa ? "Cancelado." : "Não havia nada em andamento.";
    case "listar": {
      const html = await listar(db);
      return html.startsWith("Nenhum") ? html : { html, botoes: [[{ text: "Mudar preço", callback_data: MUDAR_ALGUM }]] };
    }
    case "atualizar":
      return atualizar(db);
    case "canais":
      return listarCanais(db);
    case "status":
      return consultarStatus(db);
    case "resumo":
      return consultarResumo(db);
    case "precos":
      return (await consultarPrecos(c.alvo, db)) ?? `Não acompanho "${escapar(c.alvo)}". Veja a lista com /listar.`;
    case "adicionarcanal":
      return adicionarCanal(c.alvo, db);
    case "removercanal":
      return removerCanal(c.alvo, db);
    case "buscar": {
      const { meta } = await db
        .prepare(
          `INSERT INTO buscas (termo, maximo, minimo)
           SELECT ?1, ?2, ?4 WHERE (SELECT count(*) FROM buscas WHERE termo <> ?1) < ?3
           ON CONFLICT (termo) DO UPDATE SET maximo = excluded.maximo, minimo = excluded.minimo`,
        )
        .bind(c.termo, c.maximo, MAX_BUSCAS, c.minimo ?? 0)
        .run();
      if (!meta.changes) return `O limite é de ${MAX_BUSCAS} produtos. Remova algum com /remover.`;
      const confirmacao = `Acompanhando <b>${escapar(c.termo)}</b> <b>${descreverFaixa(c)}</b>.\nAviso assim que aparecer um post novo.`;
      try {
        const ofertas = (await buscarNoHistorico([c], db))[0]!;
        const precos = paraGuardar(c.termo, ofertas);
        if (precos.length) await guardarPrecos(precos, db).run();
        const html = `${confirmacao}\n\n${resumir(ofertas, c, Math.floor(Date.now() / 1000))}`;
        const { results } = await db
          .prepare("SELECT * FROM precos WHERE termo = ?1 AND preco >= ?2 LIMIT 3000")
          .bind(c.termo, c.minimo ?? 0)
          .all<Preco>();
        const sugestao = sugerirPreco(c, results);
        if (!sugestao) return html;
        return {
          html: `${html}\n\n${sugestao.html}`,
          botoes: [[botaoPrecoNormal(c.termo)], [botaoUsar(c.termo, sugestao.usar), botaoMudarPreco(c.termo)]],
        };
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
