-- PostgreSQL. Aplicar antes del arranque si se utiliza ddl-auto=validate.
-- Las respuestas anteriores conservan NULL: no se infiere un destinatario.
BEGIN;
ALTER TABLE public.experiencias_comentarios ADD COLUMN IF NOT EXISTS en_respuesta_a_id bigint;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_experiencia_comentario_respuesta_a' AND conrelid = 'public.experiencias_comentarios'::regclass) THEN
  ALTER TABLE public.experiencias_comentarios ADD CONSTRAINT fk_experiencia_comentario_respuesta_a
   FOREIGN KEY (en_respuesta_a_id) REFERENCES public.experiencias_comentarios(id);
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_experiencia_comentario_respuesta_a ON public.experiencias_comentarios (en_respuesta_a_id);
COMMIT;
