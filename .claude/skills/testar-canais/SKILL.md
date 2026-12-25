---
name: testar-canais
description: Avalia se canais do Telegram servem como fonte do bot. Use quando o usuário sugerir um canal novo, pedir para procurar canais ou quando um canal parar de gerar avisos.
---

1. Rode `node scripts/testar-canais.mjs --termo "<produto>" <canal> [...]`.
2. Avalie:
   - **✗ sem página pública:** não serve. Pode ser grupo, canal privado ou nome inexistente.
   - **✗ erro:** pode ser falha de rede. Repita uma vez antes de descartar.
   - **Último post há dias:** provavelmente parado.
   - **Poucos posts com preço, ou nenhum do produto:** pouco útil.
3. Confira o título: o nome do canal pode não pertencer ao site que parece.
4. Atualize `docs/canais.md` com resultado e data. Se houver um formato de preço
   novo, acrescente o trecho à tabela de formatos.
