# Arquitetura

Código completo da primeira versão. O que falta confirmar está em "A validar".

## Decisões

| Decisão | Motivo |
|---|---|
| Ler canais, não pesquisar em lojas | O post já traz cupom e preço final; lojas bloqueiam robôs |
| Página pública, não conta pessoal | Não precisa de login nem de conexão permanente |
| Cloudflare Workers, não GitHub Actions | Agendamento mais pontual e comandos respondidos na hora |
| D1 (SQLite) para os dados | Incluído no plano grátis |

## Fluxos

**Agendado:** quatro agendamentos, cada um a cada 5 min e com um quarto dos
canais, para caber na CPU (`src/grupos.ts`). Para cada canal, buscar os posts novos → extrair
preço e cupom → comparar com as buscas → avisar → gravar o último post lido.

**Webhook:** recebe os comandos. Sem argumentos, o bot pergunta o que falta e
guarda o passo em `conversa` por até 1 h. Valida o cabeçalho
`X-Telegram-Bot-Api-Secret-Token` e o ID do dono antes de qualquer ação.

**Resumo:** domingo, a partir das 10h, o primeiro agendamento envia o resumo no
lugar de uma leitura, para não somar CPU nem gastar o quinto agendamento.

**Preço de referência:** os canais só publicam promoções, então o bot mostra a
"faixa de promoção" (do 25º ao 90º percentil) e nunca a chama de preço normal. O
"De R$" dos posts é inflado: R$ 2.213 no A36, que custava uns R$ 1.750 na Amazon.
Ler lojas foi descartado: a página da Amazon tem 1,6 MB, o Buscapé pede que robôs
não usem a busca e o Mercado Livre recusa. Um botão abre a busca na Amazon.

**Botões:** identificam o produto por um hash do termo, não pelo id, que pode ser
reaproveitado. O webhook precisa pedir `callback_query`; instalações antigas são
atualizadas sozinhas na leitura seguinte (`src/webhook.ts`).

## Regras do filtro

- O produto precisa aparecer **antes** do preço. Anúncios do A37 dizem "poucas
  mudanças frente ao A36" no fim do texto.
- São ignorados preço antigo ("De R$"), parcela, desconto ("R$ 150 OFF") e
  produtos usados ou recondicionados.
- Abaixo de 40% do máximo, o preço é suspeito: acessório é descartado e o resto
  passa com ressalva.
- Feito **para** o produto não é o produto: "Adaptador para notebook", "Mochila
  Notebook" e a manchete "CABE NOTEBOOK" seguida de "Mochila" são descartados. Em
  6.406 posts, "notebook" foi de 65 para 47 resultados, sem perder nenhum notebook
- Palavra com `-` na busca exclui o post: `iphone 15 -pro`.
- O título precisa ter o modelo. Capacidade (`16gb`) e exclusões de configuração
  (`-i3`, `-128gb`) valem também nas linhas de especificação. Depois do preço, só
  nos destaques `✨`/`✖️` do `achadosdotb`: outra linha pode ser de outro produto.
- Modelo separado ou colado também vale: `s14` acha "S 14", `slim 3` acha "Slim3"
  e `-core3` exclui "Core 3".
- Nomes cortados que os canais usam são completados em `NOMES_CORTADOS`
  (`src/oferta.ts`): "Lenovo Slim3" é IdeaPad e "Vivobook Bq301" é o de 15".
- Quem busca um acessório ou um usado não sofre esses descartes.
- "Samsung" e "Galaxy" se equivalem na busca.

## Limites do plano grátis

Conferidos em 25/12/2026 na documentação de
[Workers](https://developers.cloudflare.com/workers/platform/limits/) e
[D1](https://developers.cloudflare.com/d1/platform/pricing/).

| Recurso | Limite |
|---|---|
| CPU por execução | **10 ms** (espera de rede não conta) |
| Requisições externas por execução | 50 |
| Agendamentos por conta | 5 |
| Requisições recebidas | 100 mil/dia |
| D1 | 5 milhões de linhas lidas e 100 mil escritas/dia |

**A CPU é o principal risco.** Uma página cheia tem 100 a 140 KB. Por isso:

- Guardar o ID do último post e pedir `t.me/s/<canal>?after=<id>`. Em teste, a
  página caiu para cerca de 19 KB sem posts novos e 34 KB com três.
- Dividir os canais entre execuções. Com 2 grupos, o de 7 canais gastou de 5 a
  15 ms; por isso são 4. O máximo é de 20 canais, 5 por execução. O plano grátis
  permite 5 agendamentos por conta.

- O filtro prepara cada post uma vez e descarta cedo os que não citam o produto.
  Antes disso, 30 posts x 20 buscas gastavam uns 21 ms no PC; depois, 1,5 ms.
- O `/buscar` analisa no máximo 100 posts do histórico.

## Dados

- `buscas`: termo, preço mínimo (0 = sem) e máximo em centavos. O que está abaixo
  do mínimo não gera aviso nem conta como menor preço
- `canais`: nome, ID do último post lido e desde quando falha. O dono é avisado
  após 3 h de falha e quando o canal volta
- `execucoes`: última leitura de cada grupo, para o `/status`. O histórico
  completo fica nos logs do Cloudflare
- `config`: dono e código de ligação (só na instalação pelo navegador), resumo
  ligado ou não, último resumo e versão do registro do webhook
- `conversa`: pergunta em aberto
- `precos`: preço, data e canal de cada oferta dos produtos acompanhados. Não
  expira. Começa com os 7 dias de `posts`; para ir mais longe, use
  `scripts/preencher-precos.ts`. O passado é só uma amostra: a busca do Telegram
  devolve uns 22 posts por canal
- `posts`: posts com preço dos últimos 7 dias (uns 900 por dia). O `/buscar`
  consulta só esta tabela: abrir os canais na hora passaria do limite de CPU
  O `/atualizar` repete isso para todos os produtos, com um teto de 200 posts
  dividido entre eles: com 7 produtos, gasta uns 7 ms; com 20 genéricos, 15 a 25
- `avisos`: termo, preço e data. O mesmo produto e preço só é avisado de novo
  após 24 h, mesmo que venha de outro canal

Na primeira leitura de um canal, só gravar o último ID, sem avisar posts antigos.

## Instalação

Há dois caminhos. O dono e o segredo do webhook ficam em lugares diferentes:

| | Navegador (botão do Cloudflare) | PC (`npm run instalar`) |
|---|---|---|
| Dono | Tabela `config` | Secret `DONO_ID` |
| Segredo do webhook | HMAC do token | Secret `WEBHOOK_SEGREDO` |
| Página em `/` | Ativa | 404 |

**Pelo navegador:** o Cloudflare copia o repositório, pede o token, cria o banco e
roda `npm run deploy`, que aplica as migrações. A página do Worker pede o token de
novo, em vez de uma senha: quem o tem já controla o bot, então ninguém que só
descubra o endereço consegue tomá-lo. Ela registra o webhook e devolve um link
`/start <código>`, de uso único e válido por 1 h; quem o abre vira o dono.

### Pelo PC

`npm run instalar` faz tudo: token, login, banco, publicação, webhook, perfil e
histórico inicial. Em conta nova, o agendamento só funciona depois de abrir
"Workers & Pages" no painel, que cria o subdomínio `workers.dev` (erro 10063).

O `database_id` de `wrangler.jsonc` é o do dono do repositório. Não é segredo, e
o instalador troca pelo de quem instala.

O Node só roda as ferramentas no PC e na publicação; o bot usa o ambiente do
Cloudflare. Testado no Node 26. O `.node-version` fica em 24 de propósito: ele vale
para a instalação pelo botão, e o Cloudflare só traz prontos o 22 e o 24.

Para medir o gasto: `npm run logs` e conferir `outcome` e `cpuTime`.

## A validar

- [x] `t.me/s/` responde a partir do Cloudflare (25/12/2026)
- [x] O processamento cabe em 10 ms. Com 7 canais: 23 ms na primeira leitura
      (páginas cheias, tolerado) e 4 a 5 ms nas seguintes
- [ ] O botão do Cloudflare do começo ao fim, em uma conta real
