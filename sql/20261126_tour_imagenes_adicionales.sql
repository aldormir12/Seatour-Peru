-- Migración aditiva: conserva la imagen principal y los registros existentes.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE TABLE IF NOT EXISTS tour_imagenes_adicionales (
    tour_id bigint NOT NULL REFERENCES tours(id),
    orden integer NOT NULL CHECK (orden BETWEEN 0 AND 3),
    imagen_url varchar(2048) NOT NULL,
    PRIMARY KEY (tour_id, orden)
);
-- Completar también tablas preexistentes creadas por Hibernate, sin reemplazarlas.
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='tour_imagenes_adicionales'::regclass AND contype='p') THEN
        ALTER TABLE tour_imagenes_adicionales ADD PRIMARY KEY (tour_id, orden);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='tour_imagenes_adicionales'::regclass AND conname='ck_tour_galeria_orden') THEN
        ALTER TABLE tour_imagenes_adicionales ADD CONSTRAINT ck_tour_galeria_orden CHECK (orden BETWEEN 0 AND 3);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='tour_imagenes_adicionales'::regclass AND contype='f'
        AND confrelid='tours'::regclass AND conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='tour_imagenes_adicionales'::regclass AND attname='tour_id')]) THEN
        ALTER TABLE tour_imagenes_adicionales ADD FOREIGN KEY (tour_id) REFERENCES tours(id);
    END IF;
END $$;
COMMIT;
