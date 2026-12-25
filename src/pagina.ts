// Leitura da página pública t.me/s/<canal>. Funções puras e baratas: o plano
// grátis dá 10 ms de CPU por execução (ver docs/arquitetura.md).

export interface Post {
  id: number;
  /** Data do post, em segundos desde 1970. */
  em: number;
  texto: string;
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };

export function limparHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(?:#(\d+)|(amp|lt|gt|quot|nbsp));/g, (_, codigo, nome) =>
      codigo ? String.fromCodePoint(Number(codigo)) : ENTIDADES[nome]!,
    )
    .trim();
}

/** Diferencia "canal sem posts novos" de bloqueio, erro ou canal sem página pública. */
export function ehPaginaDeCanal(html: string): boolean {
  return html.includes("tgme_channel_info");
}

/** Nome do canal como aparece nos posts. Um canal pode abrir por mais de um endereço. */
export function nomeOficial(html: string): string | null {
  return html.match(/data-post="(\w+)\//)?.[1] ?? null;
}

/** Posts com ID maior que `depoisDe`, do mais antigo ao mais novo. */
export function extrairPosts(html: string, depoisDe = 0): Post[] {
  const MARCA_POST = 'data-post="';
  const MARCA_TEXTO = "js-message_text";
  const MARCA_DATA = '<time datetime="';
  const agora = Math.floor(Date.now() / 1000);
  const posts: Post[] = [];

  let pos = html.indexOf(MARCA_POST);
  while (pos !== -1) {
    const inicio = pos + MARCA_POST.length;
    const proximo = html.indexOf(MARCA_POST, inicio);
    const fim = proximo === -1 ? html.length : proximo;
    const id = Number(html.slice(html.indexOf("/", inicio) + 1, html.indexOf('"', inicio)));

    if (id > depoisDe) {
      const marca = html.indexOf(MARCA_TEXTO, inicio);
      let texto = "";
      if (marca !== -1 && marca < fim) {
        const abre = html.indexOf(">", marca) + 1;
        texto = limparHtml(html.slice(abre, html.indexOf("</div>", abre)));
      }
      const data = html.indexOf(MARCA_DATA, inicio);
      const ms = data !== -1 && data < fim ? Date.parse(html.slice(data + MARCA_DATA.length, html.indexOf('"', data + MARCA_DATA.length))) : NaN;
      posts.push({ id, em: Number.isNaN(ms) ? agora : ms / 1000, texto });
    }
    pos = proximo;
  }
  return posts;
}
