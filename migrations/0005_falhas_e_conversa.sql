ALTER TABLE canais ADD COLUMN falha_desde INTEGER; -- segundos desde 1970; NULL se está lendo bem
ALTER TABLE canais ADD COLUMN falha_avisada INTEGER NOT NULL DEFAULT 0;

-- Pergunta que o bot fez e espera resposta. Só há um usuário, logo, uma linha.
CREATE TABLE conversa (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  passo TEXT NOT NULL,
  termo TEXT,
  em INTEGER NOT NULL
);
