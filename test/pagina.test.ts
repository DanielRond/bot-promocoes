import assert from "node:assert/strict";
import { test } from "node:test";
import { ehPaginaDeCanal, extrairPosts as extrair, limparHtml } from "../src/pagina.ts";

const extrairPosts = (html: string, depoisDe?: number) => extrair(html, depoisDe).map(({ id, texto }) => ({ id, texto }));

const post = (id: number, corpo: string) =>
  `<div class="tgme_widget_message_wrap"><div data-post="canal/${id}" data-view="x">${corpo}</div></div>`;
const texto = (t: string) => `<div class="tgme_widget_message_text js-message_text" dir="auto">${t}</div>`;

test("extrai ID e texto na ordem da página", () => {
  const html = post(10, texto("Galaxy A36<br/>R$ 1235 -CUPOM: OFFHOJE")) + post(11, texto("<b>Outro</b> &amp; mais"));
  assert.deepEqual(extrairPosts(html), [
    { id: 10, texto: "Galaxy A36\nR$ 1235 -CUPOM: OFFHOJE" },
    { id: 11, texto: "Outro & mais" },
  ]);
});

test("ignora posts já lidos", () => {
  const html = post(10, texto("a")) + post(11, texto("b"));
  assert.deepEqual(extrairPosts(html, 10), [{ id: 11, texto: "b" }]);
});

test("post só com foto não herda o texto do seguinte", () => {
  const html = post(10, "<a class='foto'></a>") + post(11, texto("b"));
  assert.deepEqual(extrairPosts(html), [
    { id: 10, texto: "" },
    { id: 11, texto: "b" },
  ]);
});

test("página sem posts devolve lista vazia", () => {
  assert.deepEqual(extrairPosts("<html></html>"), []);
});

test("decodifica entidades uma única vez", () => {
  assert.equal(limparHtml("6.7&#39;&#39; &amp;lt;"), "6.7'' &lt;");
});

test("reconhece página de canal", () => {
  assert.equal(ehPaginaDeCanal('<div class="tgme_channel_info">'), true);
  assert.equal(ehPaginaDeCanal("<h1>Too many requests</h1>"), false);
});

test("lê a data do próprio post", () => {
  const data = '<time datetime="2026-12-25T01:23:59+00:00" class="time">';
  const [a, b] = extrair(post(10, texto("a")) + post(11, texto("b") + data));
  assert.equal(b?.em, Date.parse("2026-12-25T01:23:59Z") / 1000);
  assert.notEqual(a?.em, b?.em);
});
