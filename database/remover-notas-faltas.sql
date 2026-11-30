-- Apaga as tabelas de notas e faltas, retiradas do sistema por decisao da escola.
--
-- RODAR UMA VEZ, SO DEPOIS de publicar a versao sem notas e faltas: a versao anterior ainda consulta
-- estas tabelas. NAO TEM VOLTA. Antes, confira quantas linhas existem (e guarde uma copia, se a
-- escola precisar):
--
--   SELECT (SELECT count(*) FROM notas) AS notas, (SELECT count(*) FROM faltas) AS faltas;

BEGIN;
DROP TABLE IF EXISTS faltas;
DROP TABLE IF EXISTS notas;
COMMIT;
