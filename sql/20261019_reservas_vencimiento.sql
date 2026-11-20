-- Compatible con Hibernate ddl-auto=update y bases existentes. Ejecutar antes del despliegue.
-- No cancela reservas ni modifica cupos: esa transición la realiza el servicio bajo bloqueo.
ALTER TABLE reservas ADD COLUMN IF NOT EXISTS vence_en timestamp with time zone;
ALTER TABLE reservas ADD COLUMN IF NOT EXISTS vencida boolean DEFAULT false;
UPDATE reservas r
SET vence_en = LEAST(r.creada_en + interval '15 minutes',
                    (s.fecha + s.hora_salida) AT TIME ZONE 'America/Lima')
FROM salidas_programadas s
WHERE r.salida_id = s.id AND r.estado = 'PENDIENTE'
  AND r.plan_operacion_id IS NULL AND r.vence_en IS NULL
  AND NOT EXISTS (SELECT 1 FROM pagos p WHERE p.reserva_id = r.id AND p.estado = 'APROBADO');
CREATE INDEX IF NOT EXISTS idx_reserva_pendiente_vence ON reservas(vence_en)
WHERE estado = 'PENDIENTE' AND plan_operacion_id IS NULL;
