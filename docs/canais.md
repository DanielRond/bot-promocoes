# Canais

Testados em 25/12/2026 com `scripts/testar-canais.mjs`. "A36" é o número de posts
que citam o termo na primeira página da busca, que mostra até 20.

## Em uso

| Canal | Ritmo (20 posts em) | A36 | Post mais recente do A36 |
|---|---|---|---|
| `achadosdotb` | 19,5 h | 20 | 24/12 |
| `pelandobr` | 3 h | 20 | 22/12 |
| `ofertasgamer_oficial` | 27 h | 20 | 18/12 |
| `pcdofafapromo` | 40 h | 20 | 18/12 |
| `xetdaspromocoes` | 1,9 h | 20 | 18/12 |
| `pechinchou` | 2,3 h | 20 | 17/12 |
| `Fraguas84Oficial` | 41 h | 20 | 13/12 |
| `nerdofertas` | 22 h | 20 | 18/12 |
| `promotop` | 23 h | 20 | 27/11 |
| `gpcrpromo` | 33 h | 20 | 16/12 |
| `peperaiohardware` | 25 h | 20 | 13/12 |
| `urubupromo` | 3,5 h | 20 | 18/12 |
| `boletando` | 40 h | 20 | 26/11 |

De notebooks, indicados pelo dono e testados em 31/12/2026:

| Canal | Ritmo (20 posts em) | Observação |
|---|---|---|
| `qualnotebook` | 7,4 h | O melhor para IdeaPad Slim 3i: 19 de 20 posts até R$ 3.600. Mistura anúncios de acessórios e outros produtos, e o título traz o modelo, não a palavra "notebook": busque por "ideapad", "vivobook" |
| `boletando_notebooks` | 311 h | Mesmo formato do `boletando` |
| `cacadordenotebook` | 149 h | Só notebooks, do TecnoArt; lê bem Slim 3i, Aspire Go 15 e VivoBook |
| `BenchPromos` | 177 h | Poucos posts; bom para IdeaPad Slim 3 e 3i |
| `escolhasegura` | 4,5 h | Geral, com IdeaPad Slim 3 e 3i |
| `tecnoarthardware` | 14 h | Hardware; 11 de 20 posts do Slim 3i até R$ 3.600 |
| `cupons_desconto` | 20 h | O Promobit oficial. Geral; 2 ofertas do Slim 3i, nenhuma do Aspire Go 15 |

Com estes, os 20 lugares estão ocupados: para somar outro, é preciso tirar algum.

## Abrem, mas são menos úteis para celular

| Canal | Observação |
|---|---|
| `fafaofertas` | Repete as ofertas do `pcdofafapromo` |
| `ofertasbombando` | Bom, mas pequeno; reserva |
| `promocoesecuponsglobais` | Volume muito alto (20 posts em 0,8 h), 4 posts do A36 |
| `promoimporta` | Importados; do A36, só capinhas |
| `cupomonline` | Volume muito alto (20 posts em 0,7 h), 4 posts do A36 |
| `lipeofertas` | 2 posts do A36, o último em 19/09 |
| `juaocupons` | Foco em cupons gerais, 1 post do A36 em 2025 |
| `sacaai` | Só notebooks |
| `boletando_notebooksgamer` | Funciona, mas posta pouco (20 posts em 492 h) e repete o `boletando_notebooks`; trocado pelo `cupons_desconto` em 31/12/2026 |
| `promobit` | Hardware de PC; não parece ser do site Promobit |

## Descartados

- **Parados:** `hardmobpromo`, `canaltechofertas`, `zoomofertas`
- **Atalhos para o `nerdofertas`:** `meliuz`, `cupons`, `chinasuperofertas`
- **Sem página pública:** `ctofertas`, `promobitoficial`, `pelando`, `gatry`

## Formatos reais de preço

| Trecho do post | Correto | Cuidado |
|---|---|---|
| `R$ 1235 -CUPOM: OFFHOJE` | 1.235,00 | Sem separador de milhar |
| `Valor: R$1.279,91 no PIX` | 1.279,91 | Sem espaço após `R$` |
| `De R$ 2538 Por R$ 1279` | 1.279,00 | O primeiro valor é o antigo |
| `De R$ 2.212,86 R$ 1.231,52 no Pix` | 1.231,52 | Preço antigo sem a palavra "por" |
| `por 1.074 no pix` | 1.074,00 | Sem `R$` (`urubupromo`) |
| `R$ 1.069,00 - À vista [...] R$ 1.215,56 - Parcelado em 10x` | 1.069,00 | Dois preços válidos: fica o menor. `ENCERRADA` no post descarta a oferta (`boletando`) |
| `R$ 1 no PIX com cupom` (um A36) | duvidoso | Provável erro: preço irreal deve gerar aviso com ressalva |
| `R$ 150 OFF em Smartphones [...] Galaxy A16 R$ 739 [...] Galaxy A36 R$ 1347` | 1.347,00 | Vários produtos; `R$ 150 OFF` é desconto |
| `oferta exclusiva cliente meli+ [...] R$ 1.265` | 1.265,00 | Preço condicionado a assinatura: sinalizar |
| `Aspire Go 15 [...] Core i3-1315U [...] RAM 8 GB [...] Por R$ 3.399` | 3.399,00 | Configuração fora do título (`qualnotebook`); no `achadosdotb`, só depois do preço |
| `Lenovo Slim3 R7 [...] Por: R$3.599` | 3.599,00 | Sem "IdeaPad" e com o número colado (`escolhasegura`, `achadosdotb`) |
| `Vivobook Bq301 [...] R$ 3.016,00 no PIX` | 3.016,00 | Sem o "15" (`cacadordenotebook`, `escolhasegura`) |

O cupom aparece como `Cupom: X`, `CUPOM: X`, `Use o cupom X` e `com cupom: X`.
