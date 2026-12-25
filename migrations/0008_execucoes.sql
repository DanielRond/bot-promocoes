-- Só a última leitura de cada grupo de canais, para o /status.
CREATE TABLE execucoes (
  grupo INTEGER PRIMARY KEY,
  em INTEGER NOT NULL -- segundos desde 1970
);
