import assert from "node:assert/strict";
import { test } from "node:test";
import { inicioDoDia } from "../src/precos.ts";
import { montarStatus, type Situacao } from "../src/status.ts";

const agora = 1_000_000;
const min = 60;
const bom: Situacao = {
  leituras: [1, 2, 3, 4].map((m) => agora - m * min), canais: 13, comFalha: [], produtos: 1, avisosHoje: 2,
};
const titulo = (s: Partial<Situacao>) => montarStatus({ ...bom, ...s }, agora).match(/<b>(.*)<\/b>/)?.[1];

test("status em dia", () => {
  const r = montarStatus(bom, agora);
  assert.match(r, /Tudo funcionando[\s\S]*há 1 minuto[\s\S]*13, nenhum com falha[\s\S]*hoje: 2/);
  assert.doesNotMatch(r, /Grupos/);
});

test("status percebe parada total, parcial e falha de canal", () => {
  assert.equal(titulo({ leituras: [] }), "As leituras estão paradas");
  assert.equal(titulo({ leituras: bom.leituras.map((e) => e - 3600) }), "As leituras estão paradas");
  assert.equal(titulo({ leituras: bom.leituras.slice(1) }), "Parte dos canais está sem leitura");
  assert.equal(titulo({ comFalha: ["x"] }), "Funcionando, com falha em alguns canais");
});

test("o dia vira à meia-noite de Brasília", () => {
  const s = (d: string) => Date.parse(d) / 1000;
  assert.equal(inicioDoDia(s("2026-12-26T02:00:00Z")), s("2026-12-25T03:00:00Z"));
  assert.equal(inicioDoDia(s("2026-12-26T03:00:00Z")), s("2026-12-26T03:00:00Z"));
});
