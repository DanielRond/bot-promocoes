-- Preços anunciados dos produtos acompanhados. Não expira: é a base do /precos.
CREATE TABLE precos (
  termo TEXT NOT NULL,
  canal TEXT NOT NULL,
  post INTEGER NOT NULL,
  em INTEGER NOT NULL,    -- segundos desde 1970
  preco INTEGER NOT NULL, -- centavos
  PRIMARY KEY (termo, canal, post)
) WITHOUT ROWID;
