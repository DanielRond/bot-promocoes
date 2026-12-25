/** Ajustes e estado do bot, na tabela `config`. */

export async function lerConfig(db: D1Database): Promise<Map<string, string>> {
  const { results } = await db.prepare("SELECT chave, valor FROM config").all<{ chave: string; valor: string }>();
  return new Map(results.map((c) => [c.chave, c.valor]));
}

export const gravarConfig = (chave: string, valor: string, db: D1Database) =>
  db
    .prepare("INSERT OR REPLACE INTO config (chave, valor, em) VALUES (?1, ?2, unixepoch())")
    .bind(chave, valor)
    .run();
