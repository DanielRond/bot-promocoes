import assert from "node:assert/strict";
import { test } from "node:test";
import { montarAviso } from "../src/avisos.ts";
import { interpretar } from "../src/comandos.ts";
import { formatarPreco, lerPreco } from "../src/dinheiro.ts";

test("lê e formata preços", () => {
  assert.equal(lerPreco("1100"), 110000);
  assert.equal(lerPreco("1.100,5"), 110050);
  assert.equal(lerPreco("R$1.100"), 110000);
  assert.equal(lerPreco("1.10"), null);
  assert.equal(lerPreco("0"), null);
  assert.equal(lerPreco("a36"), null);
  assert.equal(formatarPreco(123456789), "R$ 1.234.567,89");
  assert.equal(formatarPreco(99905), "R$ 999,05");
});

test("interpreta /buscar", () => {
  const esperado = { tipo: "buscar", termo: "galaxy a36", maximo: 110000 };
  assert.deepEqual(interpretar("/buscar Galaxy  A36 1100"), esperado);
  assert.deepEqual(interpretar("/buscar@meubot galaxy a36 R$ 1.100"), esperado);
  assert.deepEqual(interpretar("/buscar iphone 15 -pro 3500"), { tipo: "buscar", termo: "iphone 15 -pro", maximo: 350000 });
});

test("explica o que faltou", () => {
  for (const t of ["/buscar", "/buscar galaxy a36", "/buscar 1100", "/buscar -pro 1100", "/remover"]) {
    const c = interpretar(t);
    assert.ok(c.tipo === "ajuda" && c.erro, t);
  }
  assert.deepEqual(interpretar("oi"), { tipo: "ajuda" });
});

test("monta o aviso só com o que existe", () => {
  const base = { termo: "galaxy a36", preco: 99800, link: null, post: "https://t.me/c/1" };
  assert.equal(
    montarAviso({ ...base, pix: false, cupom: null, ressalvas: [] }),
    "🔔 galaxy a36: R$ 998,00\n💬 Post: https://t.me/c/1",
  );
  assert.match(montarAviso({ ...base, pix: true, cupom: "X123", ressalvas: ["a", "b"] }), /no Pix\n🎟️ Cupom: X123\n⚠️ Confira: a; b\n/);
});
