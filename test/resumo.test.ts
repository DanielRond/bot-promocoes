import assert from "node:assert/strict";
import { test } from "node:test";
import { interpretar } from "../src/comandos.ts";
import { comandoPara } from "../src/dinheiro.ts";
import { sugerirPreco } from "../src/precos.ts";
import { horaDoResumo, montarResumo } from "../src/resumo.ts";

test("resumo sai uma vez, domingo a partir das 10h de Brasília", () => {
  const sai = (d: string, c: [string, string][] = []) => horaDoResumo(Date.parse(d) / 1000, new Map(c));
  assert.equal(sai("2026-12-27T12:59:00Z"), false);
  assert.equal(sai("2026-12-27T13:00:00Z"), true);
  assert.equal(sai("2026-12-28T02:59:00Z"), true); // ainda domingo em Brasília
  assert.equal(sai("2026-12-28T13:00:00Z"), false);
  assert.equal(sai("2026-12-27T13:05:00Z", [["resumo_enviado", "27/12/2026"]]), false);
  assert.equal(sai("2026-12-27T13:05:00Z", [["resumo_enviado", "20/12/2026"]]), true);
  assert.equal(sai("2026-12-27T13:05:00Z", [["resumo", "nao"]]), false);
});

test("resumo mostra o que apareceu e o que não", () => {
  const l = { minimo: 0, maximo: 110000, canal: "canal", post: 7 };
  const { html } = montarResumo([{ ...l, termo: "a", preco: 120000 }, { ...l, termo: "b", preco: null }], true);
  assert.match(html, /<b>a<\/b>, até R\$ 1\.100,00\nR\$ 1\.200,00 - canal/);
  assert.match(html, /<b>b<\/b>.*\nNão apareceu nesta semana/);
  assert.equal(montarResumo([], true).botoes, undefined);
});

test("sugere preço só quando o limite está longe da realidade", () => {
  const precos = [100, 110, 120, 130.05, 140].map((p, i) => ({ termo: "x", canal: "c", post: i, em: 1e9, preco: p * 1000 }));
  const s = (maximo: number, minimo = 0, p = precos) => sugerirPreco({ termo: "x", minimo, maximo }, p);
  assert.match(s(50000)!.html, /Com R\$ 500,00, talvez nunca apareça\.[\s\S]*R\$ 1\.100,00 a R\$ 1\.300,50[\s\S]*Menor já visto: <b>R\$ 1\.000,00/);
  assert.equal(s(50000)!.usar, 130100); // reais inteiros, para cima
  assert.equal(s(95000), null); // perto o bastante
  assert.equal(s(105000), null); // já apareceu
  assert.equal(s(50000, 0, precos.slice(1)), null); // poucos dados
});

test("comando para desfazer refaz a mesma busca", () => {
  for (const f of [{ minimo: 0, maximo: 350000 }, { minimo: 90050, maximo: 350000 }]) {
    assert.deepEqual(interpretar(comandoPara("iphone 15 -pro", f)), { tipo: "buscar", termo: "iphone 15 -pro", ...f });
    assert.deepEqual(interpretar(comandoPara("iphone 15", f)), { tipo: "buscar", termo: "iphone 15", ...f });
  }
});
