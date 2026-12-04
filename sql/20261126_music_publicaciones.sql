-- Asociacion opcional; las publicaciones existentes conservan sus datos y quedan sin musica.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
ALTER TABLE experiencias_publicaciones ADD COLUMN IF NOT EXISTS music_cancion_id bigint;
ALTER TABLE experiencias_publicaciones ADD COLUMN IF NOT EXISTS music_inicio_segundo integer;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'experiencias_publicaciones'::regclass AND conname = 'fk_publicacion_music') THEN
        ALTER TABLE experiencias_publicaciones ADD CONSTRAINT fk_publicacion_music
            FOREIGN KEY (music_cancion_id) REFERENCES music_canciones(id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'experiencias_publicaciones'::regclass AND conname = 'ck_publicacion_music') THEN
        ALTER TABLE experiencias_publicaciones ADD CONSTRAINT ck_publicacion_music CHECK (
            (music_cancion_id IS NULL AND music_inicio_segundo IS NULL) OR
            (music_cancion_id IS NOT NULL AND music_inicio_segundo IS NOT NULL AND music_inicio_segundo BETWEEN 0 AND 86400));
    END IF;
END $$;
CREATE INDEX IF NOT EXISTS ix_publicacion_music ON experiencias_publicaciones(music_cancion_id) WHERE music_cancion_id IS NOT NULL;
COMMIT;
