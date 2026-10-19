-- Aplicar antes de iniciar con ddl-auto=validate. No modifica la tabla usuarios.
CREATE TABLE IF NOT EXISTS fotos_perfil (
 usuario_id bigint PRIMARY KEY REFERENCES usuarios(id),
 tipo varchar(32) NOT NULL,
 contenido bytea NOT NULL,
 CONSTRAINT ck_foto_perfil_tipo CHECK (tipo IN ('image/jpeg', 'image/png', 'image/webp')),
 CONSTRAINT ck_foto_perfil_tamano CHECK (octet_length(contenido) BETWEEN 1 AND 5242880)
);
