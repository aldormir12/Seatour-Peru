-- Aditiva e idempotente. No modifica embarcaciones ni fotografías existentes.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE TABLE IF NOT EXISTS embarcacion_imagenes_adicionales (
    embarcacion_id bigint NOT NULL REFERENCES embarcaciones(id),
    orden integer NOT NULL CHECK (orden BETWEEN 0 AND 3),
    imagen_url varchar(2048) NOT NULL,
    PRIMARY KEY (embarcacion_id, orden)
);
-- Hibernate puede haber creado la tabla antes: completar sin borrar datos.
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='embarcacion_imagenes_adicionales'::regclass AND contype='p') THEN
        ALTER TABLE embarcacion_imagenes_adicionales ADD PRIMARY KEY (embarcacion_id, orden);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='embarcacion_imagenes_adicionales'::regclass AND conname='ck_embarcacion_galeria_orden') THEN
        ALTER TABLE embarcacion_imagenes_adicionales ADD CONSTRAINT ck_embarcacion_galeria_orden CHECK (orden BETWEEN 0 AND 3);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='embarcacion_imagenes_adicionales'::regclass AND contype='f'
        AND confrelid='embarcaciones'::regclass AND conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='embarcacion_imagenes_adicionales'::regclass AND attname='embarcacion_id')]) THEN
        ALTER TABLE embarcacion_imagenes_adicionales ADD FOREIGN KEY (embarcacion_id) REFERENCES embarcaciones(id);
    END IF;
END $$;
COMMIT;
