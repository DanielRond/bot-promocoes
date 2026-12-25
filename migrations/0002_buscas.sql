CREATE TABLE buscas (
  id INTEGER PRIMARY KEY,
  termo TEXT NOT NULL UNIQUE,
  maximo INTEGER NOT NULL -- centavos
);

INSERT INTO buscas (termo, maximo) VALUES ('galaxy a36', 110000);
