<p align="center"><img src="assets/perfil.svg" width="140" alt="Etiqueta de preço sorridente com um sino"></p>

# bot-promocoes

Bot do Telegram que acompanha canais de promoção e avisa você quando um produto
aparece no preço que você quer pagar, com cupom e link.

Você diz `galaxy a36` até `1100`, e ele manda:

> **Galaxy A36**<br>
> **R$ 998,00** no Pix<br>
> R$ 102,00 abaixo do seu limite<br>
> **Menor preço já registrado** (antes: R$ 1.049,00, em 10/11/2026)
>
> Cupom: `EXEMPLO10`<br>
> Canal: @pelandobr
>
> [ Ver oferta ] [ Copiar cupom ]<br>
> [ Já comprei ] [ Mudar preço ]

- **Grátis:** roda no plano gratuito do Cloudflare, sem cartão.
- **Sem computador ligado:** depois de instalado, funciona sozinho.
- **Só seu:** cada pessoa instala o próprio bot, e ele só responde ao dono.

## Instalar pelo celular ou navegador

Sem terminal e sem programa para baixar. Você precisa de contas gratuitas no
Telegram, no [GitHub](https://github.com/signup) e no
[Cloudflare](https://dash.cloudflare.com/sign-up) (plano Free).

**1. Crie o bot.** No Telegram, abra o [@BotFather](https://t.me/BotFather),
mande `/newbot` e siga as perguntas. Copie o token que ele mostrar no fim.

**2. Toque no botão**, entre nas contas, cole o token em `TELEGRAM_TOKEN` e
confirme. O resto pode ficar como está.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/DanielRond/bot-promocoes)

**3. Abra o endereço do bot.** Quando a publicação terminar, o Cloudflare mostra
um link que acaba em `.workers.dev`. Abra e cole o token mais uma vez, para
provar que o bot é seu.

**4. Toque em "Abrir" e depois em "Iniciar".** Pronto: o bot só responde a você.
Mande `/buscar`.

> **O token é uma senha.** Quem o tiver controla o seu bot. Cole só no Cloudflare
> e na página do seu próprio bot.

## Instalar pelo computador

Dispensa o GitHub e já carrega as ofertas dos últimos 7 dias. Precisa do
[Node.js](https://nodejs.org): de preferência o 26, no mínimo o 22.19.

```bash
git clone https://github.com/DanielRond/bot-promocoes.git
cd bot-promocoes
npm install
npm run instalar
```

O `npm install` pode avisar sobre `install-scripts`; ignore, o bot funciona sem eles.

O instalador explica cada passo. Você só cria o bot no @BotFather e cola o token,
entra no Cloudflare e manda `/start`. Se ele parar no meio, rode
`npm run instalar` de novo. O token fica no seu computador, em `.dev.vars` (que o
Git ignora), e nos segredos do Cloudflare.

Sem Git? Use **Code > Download ZIP** no alto desta página, extraia e rode os dois
últimos comandos dentro da pasta.

## Usar

Toque em `/buscar` e responda às perguntas, ou mande tudo de uma vez. Se a
mensagem puder ser lida de dois jeitos, ele pergunta qual você quis dizer.

| Comando | O que faz |
|---|---|
| `/buscar galaxy a36 1100` | Acompanha um produto até um preço; repetir muda o preço |
| `/buscar galaxy a36 900 a 1100` | O mesmo, com preço mínimo e máximo |
| `/buscar iphone 15 -pro 3500` | O mesmo, ignorando posts com "pro" no título |
| `/buscar aspire go 15 16gb -i3 3500` | Memória e processador valem também nas especificações do post |
| `/listar` | Mostra os produtos acompanhados |
| `/atualizar` | Refaz a busca de todos os produtos nos posts dos últimos 7 dias |
| `/mudarpreco 1 900 a 1100` | Muda o preço de um produto, pelo número ou nome |
| `/precos 1` | Menor preço e faixa de promoção de um produto |
| `/resumo` | Menores preços da semana; chega sozinho aos domingos, e dá para desligar |
| `/remover 1` | Para de acompanhar |
| `/canais` | Mostra os canais lidos |
| `/adicionarcanal`, `/removercanal` | Mudam essa lista |
| `/status` | Diz se está tudo funcionando |
| `/exemplo` | Mostra como é um aviso |
| `/ajuda` | Explica os comandos |

O bot já vem com 13 canais. Todas as palavras da busca precisam estar no post:
`fone` pega qualquer um, e `fone jbl tune 520`, só esse modelo.

## Se algo der errado

| Problema | O que fazer |
|---|---|
| Não responde a nada | Abra o endereço `.workers.dev` e cole o token de novo; no computador, rode `npm run instalar` |
| Perdi o endereço do bot | No painel do Cloudflare, abra "Workers & Pages" e o seu bot |
| A página diz que falta o token | No painel, abra o bot, depois Settings e Variables and Secrets, e corrija o `TELEGRAM_TOKEN` |
| `/status` diz que as leituras estão paradas | Logo após instalar, espere 15 minutos |
| Nenhum aviso | Veja em `/precos` se o seu limite é realista |
| Um canal não é aceito | Só servem canais públicos; grupos e links com `+` não |
| O instalador reclama de mais de uma conta | Defina `CLOUDFLARE_ACCOUNT_ID` com o ID da conta certa |

## Limites

- Até 20 produtos e 20 canais, para caber no plano gratuito.
- Um bot por conta do Cloudflare: ele usa 4 dos 5 agendamentos gratuitos.
- O aviso leva uns 5 minutos depois do post, e o cupom pode já ter acabado.
- O bot lê o que os canais publicam, não os preços das lojas.
- Ele depende das páginas públicas do Telegram, que podem mudar.

## Atualizar ou remover

Quem instalou pelo navegador tem uma cópia do projeto no próprio GitHub. Ela não
se atualiza sozinha, mas o bot segue funcionando. No computador:

```bash
git stash && git pull && git stash pop   # guarda e devolve a sua configuração
npm install && npm run deploy
```

Para remover, rode `npx wrangler delete` e `npx wrangler d1 delete bot-promocoes`.
O segundo apaga os seus produtos e o histórico. Pelo celular, apague os dois no
painel do Cloudflare. Depois, apague o bot no
@BotFather com `/deletebot`.

## Personalizar e desenvolver

- **Foto, descrição e menu:** edite `assets/perfil.svg` e `src/perfil.ts`, e rode `node scripts/perfil-telegram.mjs`.
- **Testes:** `npm test` e `npm run tipos`.
- **Como funciona por dentro:** [arquitetura](docs/arquitetura.md) e
  [canais testados](docs/canais.md).
- **Com um agente de IA:** ele deve começar pelo [AGENTS.md](AGENTS.md).

## Licença

[MIT](LICENSE): pode usar, mudar e distribuir, mantendo o crédito.
