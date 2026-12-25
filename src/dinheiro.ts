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
