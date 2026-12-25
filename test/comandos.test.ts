import assert from "node:assert/strict";
import { test } from "node:test";
import { montarAviso } from "../src/avisos.ts";
import { interpretar } from "../src/comandos.ts";
import { formatarPreco, lerPreco } from "../src/dinheiro.ts";
import { enviar } from "../src/telegram.ts";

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

const achado = {
  termo: "galaxy a36 -pro", maximo: 110000, preco: 99800, pix: false, cupom: null, link: null,
  canal: "canal", post: "https://t.me/canal/1", ressalvas: [],
};

test("monta o aviso só com o que existe", () => {
  const m = montarAviso(achado);
  assert.equal(m.html, "<b>Galaxy A36</b>\n<b>R$ 998,00</b>\nR$ 102,00 abaixo do seu limite\n\nCanal: @canal");
  assert.deepEqual(m.botoes, [[{ text: "Abrir post no canal", url: "https://t.me/canal/1" }]]);
});

test("aviso completo tem cupom, ressalva e botões", () => {
  const m = montarAviso({ ...achado, pix: true, cupom: "X123", link: "https://meli.la/1", ressalvas: ["a", "b"] });
  assert.match(m.html, /no Pix\n[\s\S]*<code>X123<\/code>[\s\S]*Confira antes de comprar: a; b\./);
  assert.deepEqual(m.botoes?.[0]?.map((b) => b.text), ["Ver oferta", "Copiar cupom"]);
});

test("escapa texto digitado ou vindo dos canais", () => {
  assert.match(montarAviso({ ...achado, termo: "a <b> & c" }).html, /A &lt;b&gt; &amp; C/);
});

test("mensagem recusada é reenviada em texto puro com os links", async (t) => {
  const corpos: any[] = [];
  t.mock.method(console, "warn", () => {});
  t.mock.method(globalThis, "fetch", async (_u: unknown, i: RequestInit) => {
    corpos.push(JSON.parse(String(i.body)));
    return new Response("{}", { status: corpos.length === 1 ? 400 : 200 });
  });
  await enviar("1:x", "42", montarAviso({ ...achado, link: "https://meli.la/1" }));
  assert.equal(corpos.length, 2);
  assert.equal(corpos[1].parse_mode, undefined);
  assert.match(corpos[1].text, /^Galaxy A36\nR\$ 998,00[\s\S]*Ver oferta: https:\/\/meli\.la\/1/);
});
