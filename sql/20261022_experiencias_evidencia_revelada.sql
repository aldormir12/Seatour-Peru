-- Migración de esquema previa al despliegue del revelado auditado. Sin backfill ni cambios de filas.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
ALTER TABLE public.experiencias_eventos_moderacion
  DROP CONSTRAINT IF EXISTS experiencias_eventos_moderacion_accion_check;
ALTER TABLE public.experiencias_eventos_moderacion
  ADD CONSTRAINT experiencias_eventos_moderacion_accion_check
  CHECK (accion IN ('ABIERTO','DENUNCIA_REGISTRADA','EN_REVISION','CERRADO','REABIERTO','OCULTADO','RESTAURADO','EVIDENCIA_REVELADA'));
COMMIT;
