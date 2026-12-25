-- Posts com preço dos últimos dias, para o /buscar responder sem abrir os canais.
CREATE TABLE posts (
  canal TEXT NOT NULL,
  id INTEGER NOT NULL,
  em INTEGER NOT NULL, -- segundos desde 1970
  texto TEXT NOT NULL,
  PRIMARY KEY (canal, id)
) WITHOUT ROWID;

CREATE INDEX posts_em ON posts (em);
