import assert from "node:assert/strict";
import { test } from "node:test";
import { montarAviso } from "../src/avisos.ts";
import { lerNomeDeCanal } from "../src/canais.ts";
import { continuar, interpretar } from "../src/comandos.ts";
import { formatarPreco, lerPreco } from "../src/dinheiro.ts";
import { avaliarFalha, montarAvisoDeFalha } from "../src/falhas.ts";
import type { Canal } from "../src/leitura.ts";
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
  const esperado = { tipo: "buscar", termo: "galaxy a36", minimo: 0, maximo: 110000 };
  assert.deepEqual(interpretar("/buscar Galaxy  A36 1100"), esperado);
  assert.deepEqual(interpretar("/buscar@meubot galaxy a36 R$ 1.100"), esperado);
  assert.deepEqual(interpretar("/buscar iphone 15 -pro 3500"), { tipo: "buscar", termo: "iphone 15 -pro", minimo: 0, maximo: 350000 });
});

test("entende faixa de preço", () => {
  const faixa = { tipo: "buscar", termo: "galaxy a36", minimo: 90000, maximo: 110000 };
  for (const f of ["900-1100", "900 a 1100", "de 900 a 1100", "entre 900 e 1100", "R$ 900 até R$ 1.100", "1100 a 900"]) {
    assert.deepEqual(interpretar(`/buscar galaxy a36 ${f}`), faixa, f);
    assert.deepEqual(continuar("preco", "galaxy a36", f), faixa, f);
  }
  assert.deepEqual(interpretar("/buscar galaxy a36 até 1100"), { ...faixa, minimo: 0 });
  // Com R$ só no último, não há dúvida: o 15 é do nome.
  assert.deepEqual(interpretar("/buscar iphone 15 R$ 3500"), { tipo: "buscar", termo: "iphone 15", minimo: 0, maximo: 350000 });
  assert.deepEqual(interpretar("/buscar galaxy a36 de 900 até 1100"), faixa);
  assert.equal(interpretar("/buscar 900-1100").tipo, "perguntar");
});

test("dois números soltos: pergunta em vez de adivinhar", () => {
  const c = interpretar("/buscar capacitor 100 1");
  assert.deepEqual(c, { tipo: "perguntar", passo: "duvida", termo: "capacitor 100 1" });
  assert.deepEqual(continuar("duvida", "capacitor 100 1", "1"), { tipo: "buscar", termo: "capacitor", minimo: 100, maximo: 10000 });
  assert.deepEqual(continuar("duvida", "capacitor 100 1", " 2 "), { tipo: "buscar", termo: "capacitor 100", minimo: 0, maximo: 100 });
  for (const t of ["3", "0", "sim", "1.5"]) assert.equal(continuar("duvida", "capacitor 100 1", t).tipo, "perguntar", t);
  assert.deepEqual(continuar("duvida", "iphone 15 3500", "2"), { tipo: "buscar", termo: "iphone 15", minimo: 0, maximo: 350000 });
  assert.equal(interpretar("/buscar iphone 15 até 3500").tipo, "perguntar");
  assert.deepEqual(continuar("duvida", "iphone 15 até 3500", "2"), { tipo: "buscar", termo: "iphone 15", minimo: 0, maximo: 350000 });
  // Quando a pergunta já é o preço, dois números são a faixa.
  assert.deepEqual(continuar("preco", "capacitor", "100 1"), { tipo: "buscar", termo: "capacitor", minimo: 100, maximo: 10000 });
  // Sem nome antes dos números, o primeiro só pode ser o produto.
  assert.deepEqual(interpretar("/buscar 4060 2000"), { tipo: "buscar", termo: "4060", minimo: 0, maximo: 200000 });
});

test("pergunta o que faltou", () => {
  const passo = (t: string) => {
    const c = interpretar(t);
    return c.tipo === "perguntar" ? c.passo : c.tipo;
  };
  assert.equal(passo("/buscar"), "produto");
  assert.equal(passo("/buscar -pro 1100"), "produto");
  assert.equal(passo("/buscar galaxy a36"), "preco");
  assert.equal(passo("/remover"), "remover");
  assert.equal(passo("/adicionarcanal"), "adicionarcanal");
  assert.equal(passo("oi"), "ajuda");
});

test("conversa: produto, depois preço", () => {
  // Número no fim do nome é parte do produto, não preço.
  assert.deepEqual(continuar("produto", null, "iPhone 15"), { tipo: "perguntar", passo: "preco", termo: "iphone 15" });
  assert.deepEqual(continuar("preco", "iphone 15", "R$ 3.500"), { tipo: "buscar", termo: "iphone 15", minimo: 0, maximo: 350000 });
  const erro = continuar("preco", "iphone 15", "barato");
  assert.ok(erro.tipo === "perguntar" && erro.passo === "preco" && erro.termo === "iphone 15" && erro.erro);
  assert.deepEqual(continuar("removercanal", null, " @Canal "), { tipo: "removercanal", alvo: "@Canal" });
});

test("reconhece nome e link de canal", () => {
  for (const t of ["pelandobr", "@pelandobr", "t.me/pelandobr", "https://t.me/s/pelandobr", "https://t.me/pelandobr/123?x=1"]) {
    assert.equal(lerNomeDeCanal(t), "pelandobr", t);
  }
  for (const t of ["https://t.me/+AbCdEf123", "https://google.com/canal", "a b", ""]) assert.equal(lerNomeDeCanal(t), null, t);
});

test("falha de canal: avisa uma vez após 3 h e quando volta", () => {
  const h = 3600;
  const bom: Canal = { nome: "c", ultimo_post: 1, falha_desde: null, falha_avisada: 0 };
  assert.equal(avaliarFalha(bom, true, 0), null);
  assert.deepEqual(avaliarFalha(bom, false, h), { canal: "c", falha_desde: h, falha_avisada: 0 });
  const caindo = { ...bom, falha_desde: h };
  assert.equal(avaliarFalha(caindo, false, 3 * h), null);
  assert.equal(avaliarFalha(caindo, false, 4 * h)?.aviso, "caiu");
  assert.equal(avaliarFalha(caindo, true, 2 * h)?.aviso, undefined);
  const avisado = { ...caindo, falha_avisada: 1 };
  assert.equal(avaliarFalha(avisado, false, 9 * h), null);
  assert.equal(avaliarFalha(avisado, true, 9 * h)?.aviso, "voltou");
  assert.equal(montarAvisoDeFalha([avaliarFalha(bom, false, 1)!]), null);
});

const achado = {
  termo: "galaxy a36 -pro", maximo: 110000, preco: 99800, pix: false, cupom: null, link: null,
  canal: "canal", id: 1, post: "https://t.me/canal/1", ressalvas: [],
};

test("monta o aviso só com o que existe", () => {
  const m = montarAviso(achado);
  assert.equal(m.html, "<b>Galaxy A36</b>\n<b>R$ 998,00</b>\nR$ 102,00 abaixo do seu limite\n\nCanal: @canal");
  assert.deepEqual(m.botoes?.[0], [{ text: "Abrir post no canal", url: "https://t.me/canal/1" }]);
  assert.deepEqual(m.botoes?.[1]?.map((b) => b.text), ["Já comprei", "Mudar preço"]);
  assert.ok(m.botoes?.[1]?.every((b) => Buffer.byteLength(b.callback_data!) <= 64));
});

test("aviso completo tem cupom, ressalva e botões", () => {
  const m = montarAviso({ ...achado, pix: true, cupom: "X123", link: "https://meli.la/1", ressalvas: ["a", "b"] });
  assert.match(m.html, /no Pix\n[\s\S]*<code>X123<\/code>[\s\S]*Confira antes de comprar: a; b\./);
  assert.deepEqual(m.botoes?.[0]?.map((b) => b.text), ["Ver oferta", "Copiar cupom"]);
});

test("aviso diz quando é o menor preço registrado", () => {
  const em = Date.parse("2026-11-10T15:00:00Z") / 1000;
  const html = (menor: number, extra = {}) => montarAviso({ ...achado, ...extra }, { preco: menor, em }).html;
  assert.match(html(104900), /Menor preço já registrado<\/b> \(antes: R\$ 1\.049,00, em 10\/11\/2026\)/);
  assert.match(html(99800), /Igual ao menor preço já registrado, de 10\/11\/2026/);
  assert.doesNotMatch(html(89900), /registrado/);
  assert.doesNotMatch(html(104900, { ressalvas: ["preço muito baixo"] }), /registrado/);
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
