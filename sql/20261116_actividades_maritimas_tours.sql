-- PREPARADO, NO EJECUTADO. Aplicar manualmente antes de desplegar esta versión.
-- Catálogo independiente; no modifica categorías, salidas ni reservas.
-- Los tours existentes conservan NULL: no se infiere actividad ni seguridad meteorológica.
BEGIN;

CREATE TABLE IF NOT EXISTS actividades_maritimas (
    codigo varchar(64) PRIMARY KEY,
    nombre varchar(120) NOT NULL,
    activo boolean NOT NULL DEFAULT true
);

INSERT INTO actividades_maritimas (codigo, nombre, activo) VALUES
    ('AVISTAMIENTO_FAUNA_MARINA', 'Avistamiento de fauna marina', true),
    ('PASEO_EMBARCACION', 'Paseo en embarcación', true),
    ('PESCA_RECREATIVA', 'Pesca recreativa', true),
    ('OTRA_ACTIVIDAD', 'Otra actividad', true)
ON CONFLICT (codigo) DO NOTHING;

ALTER TABLE tours ADD COLUMN IF NOT EXISTS actividad_maritima_codigo varchar(64);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'tours'::regclass AND conname = 'fk_tour_actividad_maritima'
    ) THEN
        ALTER TABLE tours ADD CONSTRAINT fk_tour_actividad_maritima
            FOREIGN KEY (actividad_maritima_codigo) REFERENCES actividades_maritimas(codigo);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_tour_actividad_maritima ON tours(actividad_maritima_codigo);

COMMIT;
