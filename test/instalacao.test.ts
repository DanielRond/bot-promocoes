// Roda o Worker de verdade, já empacotado, com um Telegram de mentira.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";

const TOKEN = `123456:${"a".repeat(35)}`;
const BASE = "https://bot.exemplo.workers.dev";
const pasta = mkdtempSync(join(tmpdir(), "bot-"));
const abertos: Miniflare[] = [];

before(() => {
  const r = spawnSync("npx", ["wrangler", "deploy", "--dry-run", "--outdir", pasta], {
    encoding: "utf8", shell: process.platform === "win32",
  });
  assert.equal(r.status, 0, r.stderr);
});
after(async () => {
  await Promise.all(abertos.map((m) => m.dispose()));
  rmSync(pasta, { recursive: true, force: true });
});

async function criar(segredos: Record<string, string>, recusar: string[] = []) {
  const chamadas: { metodo: string; corpo: string }[] = [];
  const foto = readdirSync(pasta).find((a) => a.endsWith(".jpg"))!;
  const mf = new Miniflare(convertV4MiniflareOptions({
    modulesRoot: pasta,
    modules: [
      { type: "ESModule", path: join(pasta, "index.js") },
      { type: "Data", path: join(pasta, foto) },
    ],
    compatibilityDate: "2026-12-01",
    bindings: segredos,
    d1Databases: ["DB"],
    async outboundService(req: any) {
      const url = new URL(req.url);
      if (url.hostname !== "api.telegram.org") return new Response("", { status: 503 }) as any;
      const metodo = url.pathname.split("/").at(-1)!;
      chamadas.push({ metodo, corpo: await req.text() });
      const ok = !recusar.includes(metodo);
      return Response.json({ ok, result: metodo === "getMe" ? { username: "meu_bot" } : metodo === "getWebhookInfo" ? { url: `${BASE}/` } : true }, { status: ok ? 200 : 401 }) as any;
    },
  }));
  abertos.push(mf);
  const db = await mf.getD1Database("DB");
  for (const a of readdirSync("migrations").sort()) {
    const sql = readFileSync(join("migrations", a), "utf8").replace(/--.*$/gm, "");
    for (const s of sql.split(";")) if (s.trim()) await db.prepare(s).run();
  }
  const colar = async (token: string) => {
    const r = await mf.dispatchFetch(`${BASE}/instalar`, { method: "POST", body: new URLSearchParams({ token }) });
    return { status: r.status, html: await r.text() };
  };
  const mandar = (texto: string, id: number, segredo: string) =>
    mf.dispatchFetch(`${BASE}/`, {
      method: "POST",
      headers: { "x-telegram-bot-api-secret-token": segredo },
      body: JSON.stringify({ message: { text: texto, from: { id }, chat: { id, type: "private" } } }),
    });
  const tocar = (data: string, id: number, segredo: string) =>
    mf.dispatchFetch(`${BASE}/`, {
      method: "POST",
      headers: { "x-telegram-bot-api-secret-token": segredo },
      body: JSON.stringify({ callback_query: { id: "t1", data, from: { id } } }),
    });
  const enviadas = () => chamadas.filter((c) => c.metodo === "sendMessage").map((c) => JSON.parse(c.corpo));
  return { mf, db, chamadas, colar, mandar, tocar, enviadas };
}

test("instala pelo navegador: token, link de uso único e dono", async () => {
  const b = await criar({ TELEGRAM_TOKEN: TOKEN });
  const inicio = await b.mf.dispatchFetch(BASE);
  assert.equal(inicio.status, 200);
  assert.match(await inicio.text(), /<form/);

  // Token errado não faz nada, nem fala com o Telegram.
  const errado = await b.colar(`123456:${"b".repeat(35)}`);
  assert.equal(errado.status, 400);
  assert.equal(b.chamadas.length, 0);

  const certo = await b.colar(` ${TOKEN} `);
  assert.equal(certo.status, 200);
  assert.ok(!certo.html.includes(TOKEN));
  const codigo = certo.html.match(/t\.me\/meu_bot\?start=([0-9a-f]{32})"/)![1]!;
  assert.deepEqual(
    b.chamadas.map((c) => c.metodo).sort(),
    ["getMe", "setMyCommands", "setMyDescription", "setMyProfilePhoto", "setMyShortDescription", "setWebhook"],
  );
  const webhook = JSON.parse(b.chamadas.find((c) => c.metodo === "setWebhook")!.corpo);
  assert.equal(webhook.url, `${BASE}/`);
  const segredo = webhook.secret_token;

  // Sem o segredo do webhook, ou sem o código, ninguém vira dono.
  assert.equal((await b.mandar(`/start ${codigo}`, 666, "errado")).status, 404);
  await b.mandar("/start", 666, segredo);
  await b.mandar(`/start ${"0".repeat(32)}`, 666, segredo);
  assert.equal(b.enviadas().length, 0);

  await b.mandar(`/start ${codigo}`, 42, segredo);
  assert.match(b.enviadas()[0].text, /este bot é seu/);
  assert.equal(b.enviadas()[0].chat_id, "42");

  // O código não vale de novo, e o produto de exemplo sumiu.
  await b.mandar(`/start ${codigo}`, 666, segredo);
  await b.mandar("/listar", 666, segredo);
  assert.equal(b.enviadas().length, 1);
  await b.mandar("/buscar galaxy a36 1100", 42, segredo);
  assert.equal(b.enviadas().length, 2);

  // Ligar de novo não apaga os produtos.
  const outro = (await b.colar(TOKEN)).html.match(/start=([0-9a-f]{32})"/)![1]!;
  await b.mandar(`/start ${outro}`, 42, segredo);
  assert.equal(await b.db.prepare("SELECT count(*) n FROM buscas").first("n"), 1);

  // A leitura agendada encontra o dono no banco: avisa a falha de canal que já durava.
  // Aos domingos o resumo ocuparia esta leitura.
  await b.db.prepare("INSERT INTO config VALUES ('resumo', 'nao', 0)").run();
  await b.db.prepare("UPDATE canais SET falha_desde = 1").run();
  const antes = b.enviadas().length;
  await (await b.mf.getWorker()).scheduled({ cron: "*/5 * * * *" });
  assert.equal(b.enviadas().length, antes + 1);
  assert.equal(b.enviadas().at(-1).chat_id, "42");
});

test("código vencido não vale", async () => {
  const b = await criar({ TELEGRAM_TOKEN: TOKEN });
  const codigo = (await b.colar(TOKEN)).html.match(/start=([0-9a-f]{32})"/)![1]!;
  await b.db.prepare("UPDATE config SET em = em - 3601").run();
  const segredo = JSON.parse(b.chamadas.find((c) => c.metodo === "setWebhook")!.corpo).secret_token;
  await b.mandar(`/start ${codigo}`, 42, segredo);
  assert.equal(b.enviadas().length, 0);
});

test("explica token ausente ou recusado; foto recusada não impede", async () => {
  const sem = await criar({ TELEGRAM_TOKEN: "COLE_AQUI_O_TOKEN_DO_BOTFATHER" });
  assert.match(await (await sem.mf.dispatchFetch(BASE)).text(), /Falta o token/);
  const recusado = await criar({ TELEGRAM_TOKEN: TOKEN }, ["getMe"]);
  assert.match((await recusado.colar(TOKEN)).html, /não aceitou o token/);
  const semFoto = await criar({ TELEGRAM_TOKEN: TOKEN }, ["setMyProfilePhoto"]);
  assert.equal((await semFoto.colar(TOKEN)).status, 200);
});

test("instalação pelo PC: a página não existe e o dono é o do secret", async () => {
  const b = await criar({ TELEGRAM_TOKEN: TOKEN, DONO_ID: "42", WEBHOOK_SEGREDO: "s3gredo" });
  assert.equal((await b.mf.dispatchFetch(BASE)).status, 404);
  assert.equal((await b.colar(TOKEN)).status, 404);
  await b.mandar("/listar", 42, "s3gredo");
  await b.mandar("/listar", 666, "s3gredo");
  assert.equal(b.enviadas().length, 1);
});

test("botões, sugestão de preço e resumo", async () => {
  const S = "s3gredo";
  const b = await criar({ TELEGRAM_TOKEN: TOKEN, DONO_ID: "42", WEBHOOK_SEGREDO: S });
  const ultima = () => b.enviadas().at(-1);
  const termos = async () => (await b.db.prepare("SELECT termo, minimo, maximo FROM buscas ORDER BY id").all()).results;
  const agora = Math.floor(Date.now() / 1000);
  for (const [i, preco] of [99800, 110000, 116900, 120000, 130000].entries()) {
    await b.db.prepare("INSERT INTO precos (termo, canal, post, em, preco) VALUES ('galaxy a36', 'canal', ?1, ?2, ?3)").bind(i + 1, agora - 3600, preco).run();
  }

  // Limite longe da realidade: sugere e oferece mudar.
  await b.mandar("/buscar galaxy a36 500", 42, S);
  assert.match(ultima().text, /Com R\$ 500,00, talvez nunca apareça\.[\s\S]*R\$ 1\.100,00 a R\$ 1\.200,00/);
  const [[loja], [usar, botaoMudar]] = ultima().reply_markup.inline_keyboard;
  assert.equal(loja.url, "https://www.amazon.com.br/s?k=galaxy%20a36");
  await b.tocar(usar.callback_data.replace(/\d+$/, "-5"), 42, S);
  assert.equal((await termos())[0]!.maximo, 50000);
  await b.tocar(usar.callback_data, 42, S);
  assert.match(ultima().text, /até R\$ 1\.200,00/);
  assert.equal((await termos())[0]!.maximo, 120000);
  const mudar = botaoMudar.callback_data;
  await b.tocar(mudar, 42, S);
  assert.match(ultima().text, /Quanto quer pagar em <b>galaxy a36/);
  await b.mandar("900 a 1100", 42, S);
  assert.doesNotMatch(ultima().text, /talvez nunca/);
  assert.deepEqual(await termos(), [{ termo: "galaxy a36", minimo: 90000, maximo: 110000 }]);

  await b.mandar("/resumo", 42, S);
  assert.match(ultima().text, /R\$ 998,00, <b>no seu preço<\/b> - canal - <a href="https:\/\/t\.me\/canal\/1">Ver post/);
  await b.tocar(ultima().reply_markup.inline_keyboard[0][0].callback_data, 42, S);
  assert.equal(await b.db.prepare("SELECT valor FROM config WHERE chave = 'resumo'").first("valor"), "nao");

  // Estranho e botão de exemplo não mexem na lista.
  const comprei = mudar.replace("preco:", "comprei:");
  const antes = b.enviadas().length;
  await b.tocar(comprei, 666, S);
  assert.equal(b.enviadas().length, antes);
  await b.tocar("exemplo", 42, S);
  assert.equal((await termos()).length, 1);

  await b.tocar(comprei, 42, S);
  assert.equal((await termos()).length, 0);
  // O comando para desfazer refaz a busca igual.
  await b.mandar(ultima().text.match(/<code>(.*)<\/code>/)[1], 42, S);
  assert.deepEqual(await termos(), [{ termo: "galaxy a36", minimo: 90000, maximo: 110000 }]);
  await b.mandar("/remover 1", 42, S);
  await b.tocar(comprei, 42, S);
  assert.match(ultima().text, /não está mais na sua lista/);
});

test("refaz o webhook uma vez, para receber os botões", async () => {
  const b = await criar({ TELEGRAM_TOKEN: TOKEN, DONO_ID: "42", WEBHOOK_SEGREDO: "s3gredo" });
  await b.db.prepare("DELETE FROM canais").run();
  const w = await b.mf.getWorker();
  await w.scheduled({ cron: "1-59/5 * * * *" });
  await w.scheduled({ cron: "1-59/5 * * * *" });
  const registros = b.chamadas.filter((c) => c.metodo === "setWebhook");
  assert.equal(registros.length, 1);
  assert.deepEqual(JSON.parse(registros[0]!.corpo), {
    url: `${BASE}/`, secret_token: "s3gredo", allowed_updates: ["message", "callback_query"],
  });
});

test("muda o preço por comando, conversa e botão da lista", async () => {
  const S = "s3gredo";
  const b = await criar({ TELEGRAM_TOKEN: TOKEN, DONO_ID: "42", WEBHOOK_SEGREDO: S });
  const diz = async (t: string) => (await b.mandar(t, 42, S), b.enviadas().at(-1));
  const faixa = (termo: string) => b.db.prepare("SELECT minimo, maximo FROM buscas WHERE termo = ?1").bind(termo).first();

  // Com um produto só, vai direto ao preço.
  assert.match((await diz("/mudarpreco")).text, /Quanto quer pagar em <b>galaxy a36/);
  await diz("1000");
  assert.deepEqual(await faixa("galaxy a36"), { minimo: 0, maximo: 100000 });

  await diz("/buscar iphone 15 R$ 3500");
  const botao = (await diz("/listar")).reply_markup.inline_keyboard[0][0].callback_data;
  await b.tocar(botao, 42, S);
  assert.match(b.enviadas().at(-1).text, /De qual produto você quer mudar/);
  assert.match((await diz("2")).text, /Quanto quer pagar em <b>iphone 15/);
  await diz("3000 a 3300");
  assert.deepEqual(await faixa("iphone 15"), { minimo: 300000, maximo: 330000 });

  // De uma vez: a lista resolve se o 15 é do nome.
  for (const [t, minimo, maximo] of [
    ["iphone 15 3500", 0, 350000], ["iphone 15 até 3400", 0, 340000], ["iPhone 15 3000 3200", 300000, 320000],
    ["2 3100", 0, 310000], ["2 2900 a 3100", 290000, 310000], ["2 2800 3000", 280000, 300000],
  ] as const) {
    await diz(`/mudarpreco ${t}`);
    assert.deepEqual(await faixa("iphone 15"), { minimo, maximo }, t);
  }
  assert.match((await diz("/mudarpreco tv 900")).text, /Não achei/);
  assert.equal(await b.db.prepare("SELECT count(*) n FROM buscas").first("n"), 2);

  await b.db.prepare("DELETE FROM buscas").run();
  assert.match((await diz("/mudarpreco")).text, /Nenhum produto na lista/);
});
