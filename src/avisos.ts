import { formatarPreco } from "./dinheiro.ts";
import type { Oferta } from "./oferta.ts";
import { enviar } from "./telegram.ts";

export interface Achado extends Oferta {
  termo: string;
  /** Endereço do post no canal. */
  post: string;
}

const REPETIR_APOS_S = 24 * 3600;

export function montarAviso(a: Achado): string {
  return [
    `🔔 ${a.termo}: ${formatarPreco(a.preco)}${a.pix ? " no Pix" : ""}`,
    a.cupom && `🎟️ Cupom: ${a.cupom}`,
    a.ressalvas.length > 0 && `⚠️ Confira: ${a.ressalvas.join("; ")}`,
    a.link && `🛒 ${a.link}`,
    `💬 Post: ${a.post}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Avisa o dono, a não ser que o mesmo produto e preço já tenham sido avisados em 24 h. */
export async function avisar(a: Achado, db: D1Database, token: string, dono: string): Promise<boolean> {
  const agora = Math.floor(Date.now() / 1000);
  const novo = await db
    .prepare(
      `INSERT INTO avisos (termo, preco, em) VALUES (?1, ?2, ?3)
       ON CONFLICT (termo, preco) DO UPDATE SET em = excluded.em WHERE em <= ?3 - ?4
       RETURNING em`,
    )
    .bind(a.termo, a.preco, agora, REPETIR_APOS_S)
    .first();
  if (!novo) return false;

  try {
    await enviar(token, dono, montarAviso(a));
  } catch (e) {
    // Libera para a próxima leitura tentar de novo.
    await db.prepare("DELETE FROM avisos WHERE termo = ?1 AND preco = ?2").bind(a.termo, a.preco).run();
    throw e;
  }
  return true;
}
