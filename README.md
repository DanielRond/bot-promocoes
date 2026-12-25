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
> [ Ver oferta ] [ Copiar cupom ]

- **Grátis:** roda no plano gratuito do Cloudflare, sem cartão.
- **Sem computador ligado:** depois de instalado, funciona sozinho.
- **Só seu:** cada pessoa instala o próprio bot, e ele só responde ao dono.

## Instalar

Você precisa de uma conta no Telegram, uma no
[Cloudflare](https://dash.cloudflare.com/sign-up) (plano Free) e do
[Node.js](https://nodejs.org) 22.19 ou mais novo.

```bash
git clone https://github.com/DanielRond/bot-promocoes.git
cd bot-promocoes
npm install
npm run instalar
```

O instalador explica cada passo e faz o resto. Você só vai:

1. Criar o bot no [@BotFather](https://t.me/BotFather) com `/newbot` e colar o
   token que ele der.
2. Entrar no Cloudflare pelo navegador que se abre.
3. Mandar `/start` para o seu bot.

Sem Git? Use **Code > Download ZIP** no alto desta página, extraia e rode os
dois últimos comandos dentro da pasta. Se a instalação parar no meio, rode
`npm run instalar` de novo.

> **O token é uma senha.** Quem o tiver controla o seu bot. Ele fica só no seu
> computador, em `.dev.vars` (que o Git ignora), e nos segredos do Cloudflare.

## Usar

Toque em `/buscar` e responda às perguntas, ou mande tudo de uma vez.

| Comando | O que faz |
|---|---|
| `/buscar galaxy a36 1100` | Acompanha um produto até um preço; repetir muda o preço |
| `/buscar galaxy a36 900 a 1100` | O mesmo, com preço mínimo e máximo |
| `/buscar iphone 15 -pro 3500` | O mesmo, ignorando posts com "pro" no título |
| `/listar` | Mostra os produtos acompanhados |
| `/precos 1` | Menor preço e preço típico de um produto |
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
| Não responde a nada | Rode `npm run instalar` de novo |
| `/status` diz que as leituras estão paradas | Logo após instalar, espere 15 minutos |
| Nenhum aviso | Veja em `/precos` se o seu limite é realista |
| Um canal não é aceito | Só servem canais públicos; grupos e links com `+` não |
| O instalador reclama de mais de uma conta | Defina `CLOUDFLARE_ACCOUNT_ID` com o ID da conta certa |

## Limites

- Até 20 produtos e 20 canais, para caber no plano gratuito.
- O aviso leva uns 5 minutos depois do post, e o cupom pode já ter acabado.
- O bot lê o que os canais publicam, não os preços das lojas.
- Ele depende das páginas públicas do Telegram, que podem mudar.

## Atualizar ou remover

```bash
git stash && git pull && git stash pop   # guarda e devolve a sua configuração
npm install && npm run db:remoto && npm run deploy
```

Para remover, rode `npx wrangler delete` e `npx wrangler d1 delete bot-promocoes`.
O segundo apaga os seus produtos e o histórico. Depois, apague o bot no
@BotFather com `/deletebot`.

## Personalizar e desenvolver

- **Foto, descrição e menu:** edite `assets/perfil.svg` e
  `scripts/perfil-telegram.mjs`, e rode `node scripts/perfil-telegram.mjs`.
- **Testes:** `npm test` e `npm run tipos`.
- **Como funciona por dentro:** [arquitetura](docs/arquitetura.md) e
  [canais testados](docs/canais.md).
- **Com um agente de IA:** ele deve começar pelo [AGENTS.md](AGENTS.md).

## Licença

[MIT](LICENSE): pode usar, mudar e distribuir, mantendo o crédito.
