import { CRONS } from "./grupos.ts";
import { haQuanto } from "./historico.ts";
import { inicioDoDia } from "./precos.ts";
import { escapar } from "./telegram.ts";

/** Cada grupo lê a cada 5 min; a folga cobre atrasos normais do agendamento. */
const ATRASO_S = 20 * 60;

export interface Situacao {
  /** Quando cada grupo leu pela última vez. */
  leituras: number[];
  canais: number;
  comFalha: string[];
  produtos: number;
  avisosHoje: number;
}

export function registrarLeitura(grupo: number, agora: number, db: D1Database): D1PreparedStatement {
  return db.prepare("INSERT OR REPLACE INTO execucoes (grupo, em) VALUES (?1, ?2)").bind(grupo, agora);
}

export function montarStatus(s: Situacao, agora: number): string {
  const emDia = s.leituras.filter((em) => agora - em < ATRASO_S).length;
  const titulo =
    emDia === 0 ? "As leituras estão paradas"
    : emDia < CRONS.length ? "Parte dos canais está sem leitura"
    : s.comFalha.length ? "Funcionando, com falha em alguns canais"
    : "Tudo funcionando";

  return [
    `<b>${titulo}</b>`,
    "",
    `Última leitura: ${s.leituras.length ? haQuanto(agora - Math.max(...s.leituras)) : "nenhuma registrada"}`,
    emDia < CRONS.length && `Grupos de canais em dia: ${emDia} de ${CRONS.length}`,
    `Canais: ${s.canais}, ${s.comFalha.length ? `com falha: ${s.comFalha.map((c) => `@${escapar(c)}`).join(", ")}` : "nenhum com falha"}`,
    `Produtos acompanhados: ${s.produtos}`,
    `Avisos enviados hoje: ${s.avisosHoje}`,
  ]
    .filter((l) => l !== false)
    .join("\n");
}

export async function consultarStatus(db: D1Database): Promise<string> {
  const agora = Math.floor(Date.now() / 1000);
  const [execucoes, canais, totais] = await db.batch<Record<string, any>>([
    db.prepare("SELECT em FROM execucoes WHERE grupo < ?1").bind(CRONS.length),
    db.prepare("SELECT nome, falha_desde FROM canais ORDER BY nome"),
    db
      .prepare("SELECT (SELECT count(*) FROM buscas) AS produtos, (SELECT count(*) FROM avisos WHERE em >= ?1) AS avisos")
      .bind(inicioDoDia(agora)),
  ]);
  return montarStatus(
    {
      leituras: execucoes!.results.map((e) => e.em),
      canais: canais!.results.length,
      comFalha: canais!.results.filter((c) => c.falha_desde !== null).map((c) => c.nome),
      produtos: totais!.results[0]!.produtos,
      avisosHoje: totais!.results[0]!.avisos,
    },
    agora,
  );
}
