import type { Canal } from "./leitura.ts";
import { escapar } from "./telegram.ts";

/** Falhas curtas são comuns e se resolvem sozinhas: só avisa depois disto. */
const AVISAR_APOS_S = 3 * 3600;

export interface Mudanca {
  canal: string;
  falha_desde: number | null;
  falha_avisada: number;
  aviso?: "caiu" | "voltou";
}

/** O que mudou no estado de falha do canal após uma leitura; null se nada. */
export function avaliarFalha(c: Canal, ok: boolean, agora: number): Mudanca | null {
  if (ok) {
    if (c.falha_desde === null) return null;
    return { canal: c.nome, falha_desde: null, falha_avisada: 0, ...(c.falha_avisada && { aviso: "voltou" as const }) };
  }
  if (c.falha_desde === null) return { canal: c.nome, falha_desde: agora, falha_avisada: 0 };
  if (c.falha_avisada || agora - c.falha_desde < AVISAR_APOS_S) return null;
  return { canal: c.nome, falha_desde: c.falha_desde, falha_avisada: 1, aviso: "caiu" };
}

export function montarAvisoDeFalha(mudancas: Mudanca[]): string | null {
  const nomes = (tipo: Mudanca["aviso"]) =>
    mudancas.filter((m) => m.aviso === tipo).map((m) => `@${escapar(m.canal)}`).join(", ");
  const caiu = nomes("caiu");
  const voltou = nomes("voltou");
  const partes = [
    caiu && `<b>Canal com problema</b>\nNão consigo ler há mais de 3 horas: ${caiu}.\nContinuo tentando. Se quiser tirar: /removercanal`,
    voltou && `<b>Canal de volta</b>\nVoltei a ler: ${voltou}.`,
  ].filter(Boolean);
  return partes.length ? partes.join("\n\n") : null;
}

export function gravarFalhas(mudancas: Mudanca[], db: D1Database) {
  return db.batch(
    mudancas.map((m) =>
      db.prepare("UPDATE canais SET falha_desde = ?1, falha_avisada = ?2 WHERE nome = ?3")
        .bind(m.falha_desde, m.falha_avisada, m.canal),
    ),
  );
}
