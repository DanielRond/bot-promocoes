/** "1100", "1.100", "1.100,50" ou "R$ 1.100" em centavos; null se não for um preço. */
export function lerPreco(texto: string): number | null {
  const m = texto.trim().match(/^(?:R\$\s*)?(\d{1,3}(?:\.\d{3})+|\d{1,7})(?:,(\d{1,2}))?$/i);
  if (!m) return null;
  const centavos = Number(m[1]!.replaceAll(".", "")) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return centavos > 0 ? centavos : null;
}

export function formatarPreco(centavos: number): string {
  const reais = String(Math.floor(centavos / 100)).replace(/\B(?=(\d{3})+$)/g, ".");
  return `R$ ${reais},${String(centavos % 100).padStart(2, "0")}`;
}

export interface Faixa {
  /** Em centavos; 0 ou ausente = sem mínimo. */
  minimo?: number;
  maximo: number;
}

const VALOR = String.raw`(?:R\$\s*)?\d[\d.]*(?:,\d{1,2})?`;
// O hífen só vale colado: em "iphone 15 - 3500", o 15 é do nome.
const FAIXA = new RegExp(
  String.raw`(?:^|\s)(?:(?:de\s+|entre\s+)?(${VALOR})(?:-|\s+(?:a|até|ate)\s+)|entre\s+(${VALOR})\s+e\s+)(${VALOR})$`, "i");
const UNICO = new RegExp(String.raw`(?:^|\s)(?:(?:até|ate)\s+)?(${VALOR})$`, "i");

const DOIS_SOLTOS = new RegExp(String.raw`(?:^|\s)(${VALOR})\s+((?:até|ate)\s+)?(\d[\d.]*(?:,\d{1,2})?)$`, "i");

/**
 * Dois números no fim, em que o primeiro pode ser preço ou parte do nome:
 * "capacitor 100 1", "iphone 15 até 3500". `nome` é a segunda leitura.
 */
export function separarDoisNumeros(texto: string): { resto: string; faixa: Faixa; nome: string; maximo: number } | null {
  const t = texto.trim();
  const m = t.match(DOIS_SOLTOS);
  const a = m && lerPreco(m[1]!);
  const b = m && lerPreco(m[3]!);
  if (!a || !b) return null;
  const resto = t.slice(0, m.index).trim();
  // "de 900 até 1100" e "R$ 900 até 1100" só podem ser faixa.
  if (m[2] && (/^R\$/i.test(m[1]!) || /(^|\s)(de|entre)$/i.test(resto))) return null;
  return { resto, faixa: { minimo: Math.min(a, b), maximo: Math.max(a, b) }, nome: `${resto} ${m[1]}`.trim(), maximo: b };
}

/** Separa o preço ou a faixa do fim do texto: "galaxy a36 900 a 1100". */
export function separarFaixa(texto: string): { resto: string; faixa: Faixa } | null {
  const t = texto.trim();
  const f = t.match(FAIXA);
  if (f) {
    const a = lerPreco(f[1] ?? f[2]!);
    const b = lerPreco(f[3]!);
    if (a && b) return { resto: t.slice(0, f.index).trim(), faixa: { minimo: Math.min(a, b), maximo: Math.max(a, b) } };
  }
  const u = t.match(UNICO);
  const maximo = u && lerPreco(u[1]!);
  return maximo ? { resto: t.slice(0, u.index).trim(), faixa: { minimo: 0, maximo } } : null;
}

export const descreverFaixa = (f: Faixa) =>
  f.minimo ? `de ${formatarPreco(f.minimo)} a ${formatarPreco(f.maximo)}` : `até ${formatarPreco(f.maximo)}`;

/** Comando que refaz a busca, sem deixar dúvida sobre o que é nome e o que é preço. */
export const comandoPara = (termo: string, f: Faixa) =>
  `/buscar ${termo} ${f.minimo ? `${formatarPreco(f.minimo)} a ` : ""}${formatarPreco(f.maximo)}`;

export const naFaixa = (preco: number, f: Faixa) => preco >= (f.minimo ?? 0) && preco <= f.maximo;
