-- PENDIENTE: preparar el esquema antes de guardar tours en El Ñuro. No ejecutado.
-- La restricción original está documentada en pruebas-rendimiento/estructura.sql.
-- No modifica las zonas asignadas ni sus coordenadas; amplía únicamente su catálogo.
BEGIN;

ALTER TABLE tours DROP CONSTRAINT tours_zona_maritima_check;
ALTER TABLE tours ADD CONSTRAINT tours_zona_maritima_check
    CHECK (zona_maritima IN ('MANCORA', 'LOS_ORGANOS', 'CABO_BLANCO', 'TALARA', 'EL_NURO'));

COMMIT;
