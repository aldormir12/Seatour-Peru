-- Ajuste incremental BLOQUE 2: preparar después de la migración contextual base.
-- NO APLICADO. Conserva evaluaciones y decisiones históricas, no reprocesa filas.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE experiencias_evaluaciones_contextuales
    ADD COLUMN IF NOT EXISTS fallos integer NOT NULL DEFAULT 0;

DO $$
DECLARE definicion text;
BEGIN
    SELECT pg_get_constraintdef(oid) INTO definicion FROM pg_constraint
      WHERE conrelid = 'experiencias_evaluaciones_contextuales'::regclass
        AND conname = 'ck_contextual_final';
    IF definicion IS NULL OR position('APROBADO' IN definicion) = 0 THEN
        ALTER TABLE experiencias_evaluaciones_contextuales DROP CONSTRAINT IF EXISTS ck_contextual_final;
        ALTER TABLE experiencias_evaluaciones_contextuales ADD CONSTRAINT ck_contextual_final
          CHECK (decision_final IN ('APROBADO','REVISION','BLOQUEADO'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
      WHERE conrelid = 'experiencias_evaluaciones_contextuales'::regclass AND conname = 'ck_contextual_fallos') THEN
        ALTER TABLE experiencias_evaluaciones_contextuales ADD CONSTRAINT ck_contextual_fallos CHECK (fallos >= 0);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_contextual_retry_after
    ON experiencias_evaluaciones_contextuales (reintentar_en)
    WHERE ultimo_error = 'LIMITE_PROVEEDOR';
COMMIT;
