-- Dono do bot e código de ligação, quando a instalação é feita pelo navegador.
CREATE TABLE config (
  chave TEXT PRIMARY KEY,
  valor TEXT NOT NULL,
  em INTEGER NOT NULL -- segundos desde 1970
);
