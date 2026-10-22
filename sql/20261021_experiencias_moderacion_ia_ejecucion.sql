-- Bloque 3B. PostgreSQL; MANUAL, NO aplicada por Codex.
-- Requiere 20261021_experiencias_moderacion_ia_preparacion.sql y sus dependencias.
-- Ejecutar con psql -v ON_ERROR_STOP=1. No borra contenido ni modifica ddl-auto.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE public.experiencias_evaluaciones_ia
    ADD COLUMN IF NOT EXISTS reintentos_agotados boolean NOT NULL DEFAULT false;

-- Outbox: nunca almacena claves, cuerpos HTTP o imágenes. Una fila por objetivo.
CREATE TABLE IF NOT EXISTS public.experiencias_ia_cola (
    clave varchar(80) PRIMARY KEY,
    publicacion_id bigint NOT NULL REFERENCES public.experiencias_publicaciones(id),
    comentario_id bigint REFERENCES public.experiencias_comentarios(id),
    revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
    procesada bigint NOT NULL DEFAULT 0 CHECK (procesada >= 0 AND procesada <= revision),
    disponible_en timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    token uuid,
    vence_en timestamp with time zone,
    intentos integer NOT NULL DEFAULT 0 CHECK (intentos >= 0),
    agotado boolean NOT NULL DEFAULT false,
    ultimo_error varchar(100),
    CONSTRAINT ck_experiencias_ia_cola_lease CHECK ((token IS NULL) = (vence_en IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_experiencias_ia_cola_pendiente
    ON public.experiencias_ia_cola (disponible_en, clave) WHERE revision > procesada AND NOT agotado;
CREATE INDEX IF NOT EXISTS idx_experiencias_ia_evaluacion_ejecutable
    ON public.experiencias_evaluaciones_ia (solicitada_en, id)
    WHERE NOT reintentos_agotados AND estado IN ('PENDIENTE','EN_PROCESO');

-- Presupuesto único para todas las instancias; fechas calculadas con el reloj PostgreSQL y día UTC.
CREATE TABLE IF NOT EXISTS public.experiencias_ia_cuota (
    id integer PRIMARY KEY CHECK (id = 1),
    minuto timestamp with time zone NOT NULL,
    dia date NOT NULL,
    solicitudes_minuto integer NOT NULL DEFAULT 0 CHECK (solicitudes_minuto >= 0),
    solicitudes_dia integer NOT NULL DEFAULT 0 CHECK (solicitudes_dia >= 0),
    bloqueada_hasta timestamp with time zone
);
INSERT INTO public.experiencias_ia_cuota (id, minuto, dia)
VALUES (1, CURRENT_TIMESTAMP, (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date)
ON CONFLICT (id) DO NOTHING;

-- Una evaluación puede generar revisión y posteriormente UNA acción de visibilidad.
-- Reemplazo transaccional del índice 3A: conserva todas sus filas y referencias.
DROP INDEX IF EXISTS public.uk_experiencia_evento_evaluacion_ia;
CREATE UNIQUE INDEX uk_experiencia_evento_evaluacion_ia
    ON public.experiencias_eventos_moderacion (evaluacion_ia_id)
    WHERE evaluacion_ia_id IS NOT NULL AND accion IN ('OCULTADO','RESTAURADO');
CREATE UNIQUE INDEX IF NOT EXISTS uk_experiencia_evento_revision_ia
    ON public.experiencias_eventos_moderacion (evaluacion_ia_id)
    WHERE evaluacion_ia_id IS NOT NULL AND accion = 'EN_REVISION';

COMMIT;
