# bot-promocoes

Bot do Telegram que monitora canais públicos de promoção e avisa quando um
produto aparece dentro do preço desejado, já considerando cupons.

Exemplo: Galaxy A36 por no máximo R$ 1.250.

**Status:** planejamento, ainda sem código.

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

- `/buscar galaxy a36 1250`
- `/listar`
- `/remover`

### Limitações

- Só lê canais públicos com a página web liberada.
- Não garante que o cupom ainda esteja válido.
- Preços ambíguos (parcela, Pix, cashback) devem ser sinalizados no aviso.

## Próximos passos

- [ ] Escolher de 3 a 5 canais
- [ ] Testar a leitura das páginas a partir do Cloudflare
- [ ] Criar o bot no BotFather
- [ ] Implementar a primeira versão
