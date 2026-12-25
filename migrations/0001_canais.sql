CREATE TABLE canais (
  nome TEXT PRIMARY KEY,
  ultimo_post INTEGER NOT NULL DEFAULT 0
);

INSERT INTO canais (nome) VALUES
  ('achadosdotb'),
  ('pelandobr'),
  ('ofertasgamer_oficial'),
  ('pcdofafapromo'),
  ('xetdaspromocoes'),
  ('pechinchou'),
  ('Fraguas84Oficial');
