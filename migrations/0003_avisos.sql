-- Evita repetir o mesmo aviso quando vários canais postam a mesma oferta.
CREATE TABLE avisos (
  termo TEXT NOT NULL,
  preco INTEGER NOT NULL, -- centavos
  em INTEGER NOT NULL,    -- segundos desde 1970
  PRIMARY KEY (termo, preco)
);
