-- Aplicar antes del arranque si se utiliza ddl-auto=validate. No elimina datos.
ALTER TABLE experiencias_comentarios ADD COLUMN IF NOT EXISTS principal_id bigint;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_experiencia_comentario_principal' AND conrelid = 'experiencias_comentarios'::regclass) THEN
  ALTER TABLE experiencias_comentarios ADD CONSTRAINT fk_experiencia_comentario_principal FOREIGN KEY (principal_id) REFERENCES experiencias_comentarios(id);
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_experiencia_comentario_principal ON experiencias_comentarios (principal_id, creada_en, id);
