/**
 * Cada agendamento lê uma parte dos canais, para caber no limite de CPU.
 * Precisa ser igual a `triggers.crons` em wrangler.jsonc (há um teste para isso).
 */
export const CRONS = ["*/5 * * * *", "1-59/5 * * * *", "2-59/5 * * * *", "3-59/5 * * * *"];

export function doGrupo<T>(itens: T[], cron: string): { grupo: number; itens: T[] } {
  const grupo = CRONS.indexOf(cron);
  if (grupo === -1) throw new Error(`Agendamento desconhecido: ${cron}`);
  return { grupo, itens: itens.filter((_, i) => i % CRONS.length === grupo) };
}
