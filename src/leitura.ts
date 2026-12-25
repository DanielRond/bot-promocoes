import { ehPaginaDeCanal, extrairPosts, type Post } from "./pagina.ts";

export interface Canal {
  nome: string;
  ultimo_post: number;
  falha_desde: number | null;
  falha_avisada: number;
}

export interface Leitura {
  posts: Post[];
  kb: number;
}

/** Sem `ultimo_post`, lê a página cheia; com ele, pede só o que veio depois. */
export async function lerCanal(canal: Canal): Promise<Leitura> {
  const filtro = canal.ultimo_post ? `?after=${canal.ultimo_post}` : "";
  const resposta = await fetch(`https://t.me/s/${canal.nome}${filtro}`, {
    signal: AbortSignal.timeout(15_000),
  });
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);

  const html = await resposta.text();
  if (!ehPaginaDeCanal(html)) throw new Error("resposta não é a página do canal");
  return { posts: extrairPosts(html, canal.ultimo_post), kb: Math.round(html.length / 1024) };
}
