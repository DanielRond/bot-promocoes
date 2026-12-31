import assert from "node:assert/strict";
import { test } from "node:test";
import { condicoes, haQuanto, resumir, temPreco, type Encontrada } from "../src/historico.ts";

const DIA = 86400;
const o = (preco: number, dias: number, extra: Partial<Encontrada> = {}): Encontrada => ({
  preco, em: 100 * DIA - dias * DIA, canal: "canal", id: preco, pix: false, cupom: null, link: null, ressalvas: [], ...extra,
});
const agora = 100 * DIA;

test("mostra até 3 ofertas no limite, sem repetir preço", () => {
  const r = resumir([o(99800, 1), o(99800, 2), o(130000, 2), o(106900, 3), o(107400, 4), o(109400, 5)], { maximo: 110000 }, agora);
  assert.deepEqual(r.match(/R\$ [\d.,]+/g), ["R$ 998,00", "R$ 1.069,00", "R$ 1.074,00"]);
  assert.match(r, /Últimas ofertas[\s\S]*há 1 dia - canal - <a href="https:\/\/t\.me\/canal\/99800">/);
});

test("sem oferta no limite, mostra a mais barata", () => {
  const r = resumir([o(127900, 1), o(123100, 2)], { maximo: 110000 }, agora);
  assert.match(r, /Nada no seu preço[\s\S]*R\$ 1\.231,00/);
  assert.doesNotMatch(r, /1\.279/);
});

test("ignora preço suspeito e avisa quando não há nada", () => {
  assert.match(resumir([o(100, 1, { ressalvas: ["preço muito baixo"] })], { maximo: 110000 }, agora), /^Não vi/);
  assert.match(resumir([], { maximo: 110000 }, agora), /^Não vi/);
});

test("condições do banco aceitam acento, marca e espaço em GB", () => {
  assert.deepEqual(condicoes("Película galaxy a36 -pro"), {
    sql: "texto LIKE ? AND (texto LIKE '%samsung%' OR texto LIKE '%galaxy%') AND texto LIKE ?",
    valores: ["%p_l___l_%", "%_36%"],
  });
  assert.deepEqual(condicoes("128gb").valores, ["%128%gb%"]);
  assert.deepEqual(condicoes("s14"), { sql: "(texto LIKE ? OR texto LIKE ?)", valores: ["%s14%", "%s 14%"] });
});

test("tempo e detecção de preço", () => {
  assert.equal(haQuanto(10), "há 1 minuto");
  assert.equal(haQuanto(7200), "há 2 horas");
  assert.equal(haQuanto(DIA), "há 1 dia");
  assert.ok(temPreco("R$ 10") && temPreco("por 1.074 no pix"));
  assert.ok(!temPreco("Feliz Natal"));
});

test("faixa: ignora o que está abaixo do mínimo", () => {
  const faixa = { minimo: 90000, maximo: 110000 };
  const r = resumir([o(50000, 1), o(99800, 2)], faixa, agora);
  assert.match(r, /998,00/);
  assert.doesNotMatch(r, /500,00/);
  assert.match(resumir([o(50000, 1)], faixa, agora), /^Não vi esse produto a partir desse preço/);
});

test("cada oferta tem um link visível para o post", () => {
  const r = resumir([o(1500, 1)], { maximo: 100 }, agora);
  assert.match(r, /O mais barato que vi:\n.*<a href="https:\/\/t\.me\/\w+\/\d+">Ver post<\/a>/);
  assert.doesNotMatch(r, /@/);
});
