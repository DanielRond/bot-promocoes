import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CRONS, doGrupo } from "../src/grupos.ts";

test("agendamentos do código e do wrangler.jsonc são iguais", () => {
  const lista = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8").match(/"crons": (\[[^\]]*\])/)?.[1];
  assert.deepEqual(JSON.parse(lista ?? "null"), CRONS);
});

test("todo canal é lido por exatamente um grupo", () => {
  const canais = Array.from({ length: 13 }, (_, i) => i);
  const lidos = CRONS.flatMap((c) => doGrupo(canais, c).itens);
  assert.deepEqual(lidos.sort((a, b) => a - b), canais);
  assert.throws(() => doGrupo(canais, "0 0 * * *"));
});
