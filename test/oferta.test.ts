import assert from "node:assert/strict";
import { test } from "node:test";
import { acharOferta, lerOferta } from "../src/oferta.ts";

const A36 = { termo: "galaxy a36", maximo: 110000 };
const semLimite = { ...A36, maximo: 1_000_000 };
const preco = (texto: string) => acharOferta(texto, semLimite)?.preco ?? null;

test("post completo: preço, Pix, cupom e link", () => {
  const texto =
    "CORRE GALAXY A36 POR 1.000 CONTO\nCelular Samsung Galaxy A36 5G 128GB\n\nDe R$ 2.299 por R$ 1.044 no Pix\n" +
    "Use o Cupom: TECH27D07 🎟️ + Selecione Pix\n\nhttps://meli.la/1YqupzW";
  assert.deepEqual(acharOferta(texto, A36), {
    preco: 104400,
    pix: true,
    cupom: "TECH27D07",
    link: "https://meli.la/1YqupzW",
    ressalvas: [],
  });
});

test("respeita o preço máximo, inclusive", () => {
  assert.equal(acharOferta("Galaxy A36\nR$ 1.100,00", A36)?.preco, 110000);
  assert.equal(acharOferta("Galaxy A36\nR$ 1.100,01", A36), null);
});

test("formatos de preço vistos nos canais", () => {
  assert.equal(preco("Galaxy A36 128Gb\nR$ 1235\n-CUPOM: OFFHOJE"), 123500);
  assert.equal(preco("Galaxy A36\n💲 Valor: R$1.279,91 no PIX"), 127991);
  assert.equal(preco("Galaxy A36\nDe R$ 2538\nPor R$ 1279"), 127900);
  assert.equal(preco("Galaxy A36\n📉 37% OFF\nDe R$ 2.212,86\nR$ 1.231,52 no Pix"), 123152);
  assert.equal(preco("Galaxy A36 5G, 128GB\n🎟 Cupom: ZB9MELI\npor 1.074 no pix"), 107400);
  assert.equal(preco("CORRE GALAXY A36 POR 1.000 CONTO\nR$ 1.044 no Pix"), 104400);
  assert.equal(preco("Galaxy A36 por R$ 1.453,51\nDe R$ 2.278,43"), 145351);
});

test("ignora parcela e desconto", () => {
  assert.equal(preco("Galaxy A36\nR$ 1.199 em 10x de R$ 119,90"), 119900);
  assert.equal(preco("Galaxy A36\n10x R$ 119,90"), null);
  assert.equal(preco("Galaxy A36\nR$ 150 OFF\nR$ 1.199"), 119900);
});

test("lista de produtos usa o preço da linha certa", () => {
  const texto = "Cupom Amazon - R$ 150 OFF\nCupom: SSG150\nGalaxy A16 128GB R$ 739\nGalaxy A36 128GB R$ 1347\nGalaxy S24 R$ 2849";
  const oferta = acharOferta(texto, semLimite);
  assert.equal(oferta?.preco, 134700);
  assert.equal(oferta?.cupom, "SSG150");
});

test("não confunde com outro modelo", () => {
  assert.equal(preco("Galaxy A37 128 GB\nPor R$ 1.232,48 no Pix\n✖️ Poucas mudanças frente ao A36"), null);
  assert.equal(preco("Galaxy A37, melhor que o Galaxy A36\nR$ 1.232"), null);
  assert.equal(preco("Galaxy A366\nR$ 900"), null);
});

test("aceita Samsung sem Galaxy", () => {
  assert.equal(preco("Smartphone Samsung A36 5G 128GB\n💰 R$ 1140,00"), 114000);
});

test("descarta acessório e produto usado", () => {
  assert.equal(acharOferta("Capinha para Galaxy A36\nR$ 29,90", A36), null);
  assert.equal(acharOferta("Samsung Galaxy A36 capinha anti-impacto\nR$ 29,90", A36), null);
  assert.equal(acharOferta("Galaxy A36 recondicionado\nR$ 899", A36), null);
  assert.equal(acharOferta("Galaxy A36 + Capinha\nR$ 999", A36)?.preco, 99900);
});

test("sinaliza preço que pede conferência", () => {
  assert.deepEqual(acharOferta("Galaxy A36\n💰 R$ 1 no PIX com cupom:\nNKLCAN79", A36)?.ressalvas, ["preço muito baixo"]);
  assert.equal(acharOferta("oferta exclusiva cliente meli+\nGalaxy A36\nR$ 1.065", A36)?.ressalvas.length, 1);
  assert.deepEqual(acharOferta("Galaxy A36 a partir de R$ 999", A36)?.ressalvas, ["preço a partir de"]);
});

test("cupom na linha seguinte e texto que não é código", () => {
  assert.equal(acharOferta("Galaxy A36\nR$ 999 com cupom:\nMP1011", A36)?.cupom, "MP1011");
  assert.equal(acharOferta("CUPOM NOVO NA ÁREA\nGalaxy A36\nR$ 999", A36)?.cupom, null);
});

test("palavra com - exclui variações do modelo", () => {
  const busca = { termo: "iphone 15 -pro -plus", maximo: 400000 };
  assert.equal(acharOferta("iPhone 15 128GB\nR$ 3.499", busca)?.preco, 349900);
  assert.equal(acharOferta("iPhone 15 Pro 128GB\nR$ 3.999", busca), null);
});

test("acessório e usado valem quando são o que se busca", () => {
  assert.equal(acharOferta("Capinha Galaxy A36\nR$ 29,90", { termo: "capinha a36", maximo: 4000 })?.preco, 2990);
  assert.equal(acharOferta("iPhone 13 Usado\nR$ 1.999", { termo: "iphone 13 usado", maximo: 200000 })?.preco, 199900);
});

test("dois preços válidos: fica o menor; oferta encerrada é ignorada", () => {
  const texto = "👉 [MELI+] Samsung Galaxy A36 5G\n🥶 R$ 1.069,00 - À vista\n🥶 R$ 1.215,56 - Parcelado em 10x\n🎯 Cupom: MELIEBG";
  const oferta = acharOferta(texto, A36);
  assert.equal(oferta?.preco, 106900);
  assert.equal(oferta?.ressalvas.length, 1);
  assert.equal(acharOferta(texto + "\n⛔ ENCERRADA ⛔", A36), null);
});

test("comparar o mesmo post com várias buscas não mistura resultados", () => {
  const texto = "Samsung\nGalaxy A36 128\nGB\nR$ 999";
  const s24 = { termo: "galaxy s24", maximo: 500000 };
  assert.equal(acharOferta(texto, A36)?.preco, 99900);
  assert.equal(acharOferta(texto, s24), null);
  assert.equal(acharOferta("Galaxy S24\nR$ 2.000", s24)?.preco, 200000);
  assert.equal(acharOferta(texto, A36)?.preco, 99900);
});

test("preço mínimo", () => {
  const faixa = { ...A36, minimo: 90000 };
  assert.equal(acharOferta("Galaxy A36\nR$ 899,99", faixa), null);
  assert.equal(acharOferta("Galaxy A36\nR$ 900", faixa)?.preco, 90000);
  // Um mínimo baixo mostra que preço baixo é esperado: sem ressalva.
  assert.deepEqual(acharOferta("Whey\nR$ 30", { termo: "whey", minimo: 2000, maximo: 10000 })?.ressalvas, []);
});

test("descarta o que só é feito para o produto", () => {
  const notebook = { termo: "notebook", maximo: 100 };
  for (const t of [
    "Adaptador Wi-Fi Davely para Computador e Notebook USB 3.0\nR$ 31",
    "📣 Light Bar Monitor, Led, Luminária, Notebook\nR$ 15 + 630 moedas no App",
    "Mochila 20L Notebook 16 USB Impermeável\nDe R$ 98 por R$ 44",
    "CASA NOVA PRO SEU NOTEBOOK\nMochila Viagem Executiva\nDe R$ 216 por R$ 65",
    "CABE NOTEBOOK E O RESTO DA VIDA\n🎒 Mochila Impermeável\nR$ 39",
  ]) assert.equal(lerOferta(t, notebook), null, t);
  assert.equal(lerOferta("Volante Logitech G920 para Xbox Series X|S, Xbox One e PC\nR$ 1388", { termo: "xbox", maximo: 1 }), null);
});

test("não confunde nome e descrição com acessório", () => {
  const le = (termo: string, texto: string) => lerOferta(texto, { termo, maximo: 1 })?.preco;
  assert.equal(le("iphone 17 pro 256gb", "iPhone 17 Pro 256GB\nR$ 8.341"), 834100);
  assert.equal(le("notebook 16gb", "Notebook Lenovo Memória RAM 16GB\nR$ 3.349"), 334900);
  assert.equal(le("notebook", "Lenovo cai 36% para quem busca notebook bom e barato\nR$ 2.965"), 296500);
  assert.equal(le("notebook", "NOTEBOOK ROSÉ PRA TRABALHAR COM ESTILO\nNotebook Positivo\nR$ 1.739"), 173900);
  // Quem procura o acessório continua recebendo.
  assert.equal(le("mochila notebook", "Mochila Notebook Viagem\nR$ 39"), 3900);
  assert.equal(le("controle ps5", "Controle PS5 DualSense\nR$ 313"), 31300);
  assert.equal(le("caixa de som", "Caixa de Som Gamer para PC e Notebook\nR$ 36"), 3600);
});
