# bot-promocoes

Bot do Telegram que monitora canais públicos de promoção e avisa quando um
produto aparece dentro do preço desejado, já considerando cupons.

Exemplo: Galaxy A36 por no máximo R$ 1.100.

**Status:** funcionando. Lê 13 canais, filtra, avisa e aceita comandos.

## Plano

- **Custo:** zero, sem depender de um PC ligado.
- **Hospedagem:** Cloudflare Workers (plano grátis), código no GitHub.
- **Fonte:** páginas públicas dos canais (`https://t.me/s/<canal>`), sem login.
- **Frequência:** a cada 5 minutos.

### Fluxo

1. Abrir as páginas dos canais escolhidos.
2. Separar os posts ainda não vistos.
3. Filtrar por produto e preço, ignorando acessórios e usados.
4. Enviar preço, cupom e link no privado do Telegram.

### Comandos

- `/buscar galaxy a36 1100`
- `/listar`
- `/buscar iphone 15 -pro 3500` (ignora posts com "pro")
- `/remover 1`
- `/precos 1`
- `/status`
- `/canais`, `/adicionarcanal`, `/removercanal`

### Limitações

- Só lê canais públicos com a página web liberada.
- Não garante que o cupom ainda esteja válido.
- Preços ambíguos (parcela, Pix, cashback) devem ser sinalizados no aviso.

## Próximos passos

- [x] Testar canais e listar os melhores ([docs/canais.md](docs/canais.md))
- [x] Definir os canais (13 em uso)
- [x] Ler os canais localmente
- [x] Testar a leitura a partir do Cloudflare
- [x] Filtrar por produto e preço
- [x] Criar o bot no BotFather
- [x] Implementar avisos e comandos
- [x] Ligar o bot ao Telegram

## Documentação

- [Arquitetura e limites](docs/arquitetura.md)
- [Canais testados](docs/canais.md)
- [Guia para agentes de IA](AGENTS.md)
