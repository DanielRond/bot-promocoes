import assert from "node:assert/strict";
import { test } from "node:test";
import { interpretar } from "../src/comandos.ts";
import { resumirPrecos, type Preco } from "../src/precos.ts";

const DIA = 86400;
const agora = Date.parse("2026-12-25T12:00:00Z") / 1000;
const busca = { termo: "galaxy a36", maximo: 110000 };
const p = (preco: number, dias: number, canal = "canal"): Preco => ({ termo: "galaxy a36", canal, post: 1, em: agora - dias * DIA, preco });

test("menor, faixa de promoção e quantas no limite", () => {
  const r = resumirPrecos(busca, [p(99800, 3), p(89900, 45), p(123100, 1), p(127900, 7), p(145300, 5)], agora);
  assert.match(r, /Menor preço: <b>R\$ 899,00<\/b>, em 10\/11\/2026/);
  assert.match(r, /Em promoção, costuma sair por: <b>R\$ 998,00 a R\$ 1\.279,00/);
  assert.match(r, /2 de 5 ofertas, a última há 3 dias/);
  assert.match(r, /desde 10\/11\/2026/);
});

test("mesma oferta em vários canais no mesmo dia conta uma vez", () => {
  const r = resumirPrecos(busca, [p(99800, 3), p(99800, 3, "outro"), p(123100, 1)], agora);
  assert.match(r, /1 de 2 ofertas/);
  assert.doesNotMatch(r, /Em promoção/);
});

test("sem preços e sem oferta no limite", () => {
  assert.match(resumirPrecos(busca, [], agora), /Ainda não tenho preços/);
  assert.match(resumirPrecos(busca, [p(123100, 1)], agora), /nenhuma de 1 oferta\n/);
});

test("interpreta /precos", () => {
  assert.deepEqual(interpretar("/precos 1"), { tipo: "precos", alvo: "1" });
  assert.deepEqual(interpretar("/precos"), { tipo: "perguntar", passo: "precos" });
});

test("abaixo do mínimo não conta como menor preço", () => {
  const r = resumirPrecos({ ...busca, minimo: 90000 }, [p(50000, 3), p(99800, 3), p(123100, 1)], agora);
  assert.match(r, /Seu preço: de R\$ 900,00 a R\$ 1\.100,00/);
  assert.match(r, /Menor preço: <b>R\$ 998,00/);
  assert.match(r, /1 de 2 ofertas/);
});
