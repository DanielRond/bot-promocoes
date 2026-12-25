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
      return Response.json({ ok, result: metodo === "getMe" ? { username: "meu_bot" } : true }, { status: ok ? 200 : 401 }) as any;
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
  const enviadas = () => chamadas.filter((c) => c.metodo === "sendMessage").map((c) => JSON.parse(c.corpo));
  return { mf, db, chamadas, colar, mandar, enviadas };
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
