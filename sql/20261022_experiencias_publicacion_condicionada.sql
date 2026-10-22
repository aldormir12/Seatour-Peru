-- BLOQUE 2.2. NO APLICADA. Requiere publicaciones/comentarios y las migraciones IA/contextuales.
-- También está incorporada a la migración contextual base para instalaciones nuevas.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE experiencias_publicaciones
    ADD COLUMN IF NOT EXISTS estado_publicacion_ia varchar(32) NOT NULL DEFAULT 'PUBLICADO';
ALTER TABLE experiencias_comentarios
    ADD COLUMN IF NOT EXISTS estado_publicacion_ia varchar(32) NOT NULL DEFAULT 'PUBLICADO',
    ADD COLUMN IF NOT EXISTS aviso_pendiente boolean NOT NULL DEFAULT false;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'experiencias_publicaciones'::regclass
                   AND conname = 'ck_publicacion_estado_preventivo') THEN
        ALTER TABLE experiencias_publicaciones ADD CONSTRAINT ck_publicacion_estado_preventivo
            CHECK (estado_publicacion_ia IN ('PUBLICADO','PENDIENTE_OPENAI','PENDIENTE_GROQ','REVISION_ADMIN'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'experiencias_comentarios'::regclass
                   AND conname = 'ck_comentario_estado_preventivo') THEN
        ALTER TABLE experiencias_comentarios ADD CONSTRAINT ck_comentario_estado_preventivo
            CHECK (estado_publicacion_ia IN ('PUBLICADO','PENDIENTE_OPENAI','PENDIENTE_GROQ','REVISION_ADMIN'));
    END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_publicacion_publica_preventiva
    ON experiencias_publicaciones (creada_en DESC, id DESC)
    WHERE eliminada_en IS NULL AND NOT oculta AND estado_publicacion_ia = 'PUBLICADO';
CREATE INDEX IF NOT EXISTS idx_comentario_publico_preventivo
    ON experiencias_comentarios (publicacion_id, principal_id, creada_en, id)
    WHERE eliminada_en IS NULL AND NOT oculto AND estado_publicacion_ia = 'PUBLICADO';
CREATE INDEX IF NOT EXISTS idx_comentario_aviso_preventivo
    ON experiencias_comentarios (publicacion_id) WHERE aviso_pendiente AND eliminada_en IS NULL;

-- Default PUBLICADO/false preserva visibilidad histórica. No encola ni sanciona contenido anterior.
COMMIT;
