-- Para instalaciones que ya aplicaron el limite anterior. No elimina fotos.
BEGIN;
ALTER TABLE fotos_perfil DROP CONSTRAINT IF EXISTS ck_foto_perfil_tamano;
ALTER TABLE fotos_perfil ADD CONSTRAINT ck_foto_perfil_tamano CHECK (octet_length(contenido) BETWEEN 1 AND 5242880);
COMMIT;
