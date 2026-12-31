// Extrai a oferta de um produto do texto de um post. Funções puras, testadas
// com posts reais. Formatos conhecidos em docs/canais.md.

import { naFaixa, type Faixa } from "./dinheiro.ts";

export interface Busca extends Faixa {
  /**
   * Palavras que o título precisa ter. Com "-" na frente, que não pode ter.
   * Memória ("16gb") e o que descreve a configuração ("-i3") também valem nas especificações.
   */
  termo: string;
}

export interface Oferta {
  /** Em centavos. */
  preco: number;
  pix: boolean;
  cupom: string | null;
  link: string | null;
  /** Motivos para o dono conferir antes de confiar no preço. */
  ressalvas: string[];
}

// Sem "R$", só vale no formato "por 1.074 no pix".
const PRECO = /(?:R\$\s*|\bpor\s+(?=[\d.,]+\s+(?:no|via)\s+pix\b))(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?(?!\d)/gi;
// Valores que não são o preço final: preço antigo, parcela, desconto, mínimo de compra.
const ANTES_INVALIDO = /(?:\bde|\bera|\d+\s*x|acima de|economize|desconto|cashback|frete)\s*:?\s*$/i;
const DEPOIS_INVALIDO = /^\s*(?:off\b|de (?:desconto|cashback|volta))/i;
const A_PARTIR = /a partir de\s*:?\s*$/i;

const COMPARACAO = /(?:frente ao?|comparad[oa] ao?|(?:do )?que o|melhor que|\bvs\.?)\s*(?:samsung\s*)?(?:galaxy\s*)?$/;
const ACESSORIO = /\b(?:capa|capinha|case|pelicula|suporte|carregador|cabo|compativel)\b/;
// Produtos que costumam citar outro: "Mochila Notebook 16", "Controle Xbox / PC / iPhone".
const PERIFERICO =
  /\b(?:mochila|bolsa|adaptador|luminaria|light ?bar|power ?bank|hub|dock|controle|controlador|gamepad|joystick|caixa de som|memoria ram)\b/;
// "Adaptador para computador e notebook", "casa nova pro seu iphone". Não vale
// "para quem busca", "para jogar" nem "para desktop"; "pro" sozinho costuma ser modelo (iPhone 17 Pro).
const PARA_O_PRODUTO =
  /(?:\b(?:para|pra)|\bpro (?:seu|teu)|\bp\/)\s+(?!(?:quem|que|desktop|jogos?|casa|cozinha|uso)\b|\w+[aei]r\b)(?:[^\s:.!?\p{Extended_Pictographic}]+\s+){0,8}$/u;
// A manchete cita o produto e a linha seguinte diz o que é: "CABE NOTEBOOK E TUDO" / "Mochila 20L".
const LINHA_DE_ACESSORIO =
  /^[^a-z0-9]*(?:(?:kit|mini|super)\s+)?(?:mochila|bolsa|adaptador|luminaria|light ?bar|power ?bank|hub usb|controle(?! remoto| de)|gamepad|caixa de som|capa(?! dura| comum)|capinha|case|pelicula|carregador|cabo)\b/m;
const NAO_NOVO = /\b(?:usad[oa]|seminov[oa]|recondicionad[oa]|vitrine|refurbished)\b/;
const ENCERRADA = /\bencerrad[oa]\b/;
const RESTRITO = /\bmeli\s*\+|\bexclusiv[oa]\b.*\b(?:prime|clientes?|assinantes?|app)\b|primeira compra|\bcupom (?:visa|master(?:card)?|elo)\b/;

// Canais como o qualnotebook põem no título só o modelo, e a configuração em outras linhas.
const LINHA_DE_ESPECIFICACAO = /\b(?:processador|core|ryzen|celeron|pentium|snapdragon|ram|ssd|memoria|armazenamento)\b/;
/** Depois do preço, só valem os destaques do achadosdotb: outra linha pode ser de outro produto. */
const DESTAQUE = /^\s*[✨✖]/u;
const CAPACIDADE = /^\d+(?:gb|tb)$/;
/** Palavras que descrevem a configuração. As outras, como "pro", só excluem pelo título. */
const DE_CONFIGURACAO = /\d|^(?:celeron|pentium|snapdragon|intel|amd|linux)$/;
// "expansível até 16GB", "melhor que o Core i3": não é o que o produto tem.
const NAO_E_DO_PRODUTO = /(?:\bate|\bpara|\bque(?: o)?|(?:superior|frente|comparado) ao?|\bvs\.?)\s+(?:intel\s+)?(?:core\s+)?$/;

/** Abaixo desta fração do máximo, o preço provavelmente é erro de digitação ou acessório. */
const FRACAO_SUSPEITA = 0.4;

export const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/(\d)[ \t]+(gb|tb)\b/g, "$1$2");

/** Muitos posts dizem só "Samsung A36": para a busca, "galaxy" e "samsung" se equivalem. */
const unificarMarca = (s: string) => s.replace(/\b(?:samsung[ \t]+galaxy|samsung)\b/g, "galaxy");

/**
 * "s14" também aparece como "s 14", e "core3" como "core 3". Null se não há o que
 * separar: com a, e, o ou x sozinhos, "12 a 36" e "10 x 3" virariam modelos.
 */
export function separado(palavra: string): string | null {
  const m = palavra.match(/^([a-z]{2,}|[^\W\d_aeox])(\d+[a-z]*)$/);
  return m && `${m[1]} ${m[2]}`;
}

/** Formas de escrever a mesma palavra. */
type Palavra = string[];

/**
 * Posts que cortam parte do nome do produto. `like` acha esses posts no banco
 * quando a busca pede `palavra`, que neles não está escrita.
 */
export const NOMES_CORTADOS = [
  // "Lenovo Slim3 R7" é o IdeaPad Slim 3. O Yoga Slim sempre traz "Yoga".
  { corte: /\blenovo[ \t]+(?=slim[ \t]*[135])/g, inteiro: "lenovo ideapad ", palavra: "ideapad", like: "%lenovo slim%" },
  // "Vivobook Bq301": os códigos BQ são os de tela de 15,6" (conferido em 6 canais em 31/12/2026).
  { corte: /\bvivobook[ \t]+(?=bq\d{3})/g, inteiro: "vivobook 15 ", palavra: "15", like: "%vivobook bq%" },
];

const completarNomes = (s: string) => NOMES_CORTADOS.reduce((t, n) => t.replace(n.corte, n.inteiro), s);

interface Termo {
  termo: string;
  palavras: Palavra[];
  /** Parte de `palavras` que pode estar só nas especificações. */
  capacidades: Palavra[];
  /** O resto de `palavras`, que precisa estar no título. */
  modelo: Palavra[];
  proibidas: Palavra[];
  /** Parte de `proibidas` que também vale nas especificações. */
  configuracoes: Palavra[];
}

interface PostPreparado {
  texto: string;
  normalizado: string;
  /** Normalizado, com "samsung" trocado por "galaxy" e os nomes cortados completos. */
  unificado: string;
  linhas: string[];
  /** Linhas de `unificado`, nas mesmas posições de `linhas`. */
  titulos: string[];
}

// Cada post é comparado com todas as buscas em sequência. Guardar o último post e
// os termos já preparados evita repetir a parte cara (limite de 10 ms de CPU).
const termos = new Map<string, Termo>();
let ultimo: PostPreparado | null = null;

function prepararTermo(original: string): Termo {
  let t = termos.get(original);
  if (!t) {
    const termo = unificarMarca(normalizar(original));
    const partes = termo.split(/\s+/).filter(Boolean);
    const formas = (p: string): Palavra => [p, separado(p)].filter((f) => f !== null);
    const pedidas = partes.filter((p) => !p.startsWith("-"));
    // "slim 3" também aparece como "slim3": a forma colada vale pelas duas palavras.
    const colada = (a = "", b = "") => (/^[a-z]{2,}$/.test(a) && /^\d+[a-z]*$/.test(b) && !CAPACIDADE.test(b) ? [a + b] : []);
    const palavras = pedidas.map((p, i) => [...formas(p), ...colada(p, pedidas[i + 1]), ...colada(pedidas[i - 1], p)]);
    const proibidas = partes.filter((p) => p.length > 1 && p.startsWith("-")).map((p) => formas(p.slice(1)));
    const modelo = palavras.filter(([p]) => !CAPACIDADE.test(p!));
    t = {
      termo,
      palavras,
      // Quem busca só "16gb" quer isso no título.
      capacidades: modelo.length ? palavras.filter((p) => !modelo.includes(p)) : [],
      modelo: modelo.length ? modelo : palavras,
      proibidas,
      configuracoes: proibidas.filter(([p]) => DE_CONFIGURACAO.test(p!)),
    };
    if (termos.size > 100) termos.clear();
    termos.set(original, t);
  }
  return t;
}

function prepararPost(texto: string): PostPreparado {
  if (ultimo?.texto === texto) return ultimo;
  const linhas = texto.split("\n").filter((l) => l.trim());
  const normalizado = normalizar(linhas.join("\n"));
  const unificado = completarNomes(unificarMarca(normalizado));
  return (ultimo = { texto, normalizado, unificado, linhas, titulos: unificado.split("\n") });
}

/** Posição da palavra inteira na linha, em qualquer das formas, ou -1. */
function acharPalavra(linha: string, formas: Palavra): number {
  for (const p of formas) {
    let i = linha.indexOf(p);
    while (i !== -1 && (/[a-z0-9]/.test(linha[i - 1] ?? "") || /[a-z0-9]/.test(linha[i + p.length] ?? ""))) {
      i = linha.indexOf(p, i + 1);
    }
    if (i !== -1) return i;
  }
  return -1;
}

/** Posições da primeira e da última palavra (em geral, o modelo), se todas estiverem na linha. */
function acharTermo(linha: string, palavras: Palavra[]): { inicio: number; fim: number } | null {
  let inicio = Infinity;
  let fim = -1;
  for (const p of palavras) {
    const i = acharPalavra(linha, p);
    if (i === -1) return null;
    inicio = Math.min(inicio, i);
    fim = Math.max(fim, i);
  }
  return { inicio, fim };
}

/** Linhas que descrevem o produto do título `i`, cujo preço termina antes da linha `fim`. */
function especificacoes({ linhas, titulos }: PostPreparado, i: number, fim: number): string[] {
  const achadas = [];
  for (let k = i + 1; k < linhas.length; k++) {
    if (k >= fim && !DESTAQUE.test(linhas[k]!)) {
      if (precosDaLinha(linhas[k]!).length) break; // Começou outro produto.
      continue;
    }
    if (LINHA_DE_ESPECIFICACAO.test(titulos[k]!)) achadas.push(titulos[k]!);
  }
  return achadas;
}

function temEspecificacao(specs: string[], palavra: Palavra): boolean {
  return specs.some((linha) => {
    const i = acharPalavra(linha, palavra);
    return i !== -1 && !NAO_E_DO_PRODUTO.test(linha.slice(0, i));
  });
}

function precosDaLinha(linha: string): { valor: number; aPartir: boolean }[] {
  const precos = [];
  for (const m of linha.matchAll(PRECO)) {
    const antes = linha.slice(0, m.index);
    const aPartir = A_PARTIR.test(antes);
    if (!aPartir && ANTES_INVALIDO.test(antes)) continue;
    if (DEPOIS_INVALIDO.test(linha.slice(m.index + m[0].length))) continue;
    precos.push({ valor: Number(m[1]!.replaceAll(".", "")) * 100 + Number(m[2] ?? 0), aPartir });
  }
  return precos;
}

function acharCupom(texto: string): string | null {
  // "CUPOM" todo em maiúsculas só vale com ":", senão "CUPOM NOVO" viraria código.
  return texto.match(/(?:[Cc]upom\s*:?|CUPOM\s*:)\s*([A-Z0-9]{4,})\b/)?.[1] ?? null;
}

/** Oferta do produto na faixa de preço, ou null se o post não atende à busca. */
export function acharOferta(texto: string, busca: Busca): Oferta | null {
  const oferta = lerOferta(texto, busca);
  return oferta && naFaixa(oferta.preco, busca) ? oferta : null;
}

/** Oferta do produto a qualquer preço. A faixa só serve para julgar se o preço é suspeito. */
export function lerOferta(texto: string, busca: Busca): Oferta | null {
  const { termo, palavras, capacidades, modelo, proibidas, configuracoes } = prepararTermo(busca.termo);
  const post = prepararPost(texto);
  // Descarta cedo a grande maioria dos posts, que nem cita o produto.
  if (!palavras.every((formas) => formas.some((p) => post.unificado.includes(p)))) return null;
  if (ENCERRADA.test(post.normalizado)) return null;
  const { linhas, titulos } = post;

  for (let i = 0; i < linhas.length; i++) {
    const titulo = titulos[i]!;
    const pos = acharTermo(titulo, modelo);
    if (!pos || COMPARACAO.test(titulo.slice(0, pos.fim))) continue;
    const faltam = capacidades.filter((p) => acharPalavra(titulo, p) === -1);
    if (!faltam.length && proibidas.some((p) => acharPalavra(titulo, p) !== -1)) return null;

    // O preço é o da linha do produto ou o do primeiro grupo de linhas seguintes.
    let fim = i;
    const precos = precosDaLinha(linhas[i]!);
    if (!precos.length) {
      for (fim = i + 1; fim < linhas.length; fim++) {
        const daLinha = precosDaLinha(linhas[fim]!);
        if (!daLinha.length && precos.length) break;
        precos.push(...daLinha);
      }
    }
    if (faltam.length || configuracoes.length) {
      const specs = especificacoes(post, i, fim);
      if (faltam.some((p) => !temEspecificacao(specs, p))) continue;
      if (proibidas.some((p) => acharPalavra(titulo, p) !== -1)) return null;
      if (configuracoes.some((p) => temEspecificacao(specs, p))) return null;
    }
    if (!precos.length) return null; // Citado só depois do preço: é outro produto.

    const menor = precos.reduce((a, b) => (b.valor < a.valor ? b : a));

    const descricao = normalizar(linhas.slice(i, fim).join("\n") || linhas[i]!);
    // Quem pôs um mínimo já disse a partir de que preço confia.
    const suspeito = menor.valor < Math.min(busca.maximo * FRACAO_SUSPEITA, busca.minimo || Infinity);
    // Os descartes não valem para quem busca justamente um usado ou um acessório.
    if (!NAO_NOVO.test(termo) && NAO_NOVO.test(descricao)) return null;
    if (!ACESSORIO.test(termo) && !PERIFERICO.test(termo)) {
      const antes = titulo.slice(0, pos.inicio);
      if (ACESSORIO.test(titulo.slice(0, pos.fim)) || PERIFERICO.test(antes) || PARA_O_PRODUTO.test(antes)) return null;
      if (LINHA_DE_ACESSORIO.test(normalizar(linhas.slice(i + 1, fim).join("\n")))) return null;
      if (suspeito && ACESSORIO.test(descricao)) return null;
    }

    const resto = linhas.slice(i).join("\n");
    const ressalvas = [];
    if (suspeito) ressalvas.push("preço muito baixo");
    if (menor.aPartir) ressalvas.push("preço a partir de");
    if (RESTRITO.test(post.normalizado)) ressalvas.push("pode valer só para certos clientes ou cartões");

    return {
      preco: menor.valor,
      pix: /\bpix\b/i.test(resto),
      cupom: acharCupom(resto) ?? acharCupom(texto),
      link: resto.match(/https?:\/\/\S+/)?.[0] ?? null,
      ressalvas,
    };
  }
  return null;
}
