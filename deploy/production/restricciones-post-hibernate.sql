-- Complemento de BASE NUEVA: reproduce checks de los CREATE TABLE originales
-- que no se aplican cuando Hibernate ya creo esas tablas. No cambia decisiones,
-- politicas, modelos, cuotas ni registros. Ejecutar mediante el maestro psql.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $restricciones$
DECLARE regla record;
BEGIN
    FOR regla IN SELECT * FROM (VALUES
        -- sql/20261018_fotos_perfil.sql (tamano actualizado por su incremental).
        ('fotos_perfil', 'ck_foto_perfil_tipo',
         $$tipo IN ('image/jpeg','image/png','image/webp')$$),
        ('fotos_perfil', 'ck_foto_perfil_tamano',
         $$octet_length(contenido) BETWEEN 1 AND 5242880$$),
        -- sql/20261021_experiencias_denuncias_incidentes.sql.
        ('experiencias_incidentes', 'experiencias_incidentes_estado_check',
         $$estado IN ('ABIERTO','EN_REVISION','CERRADO')$$),
        ('experiencias_incidentes', 'experiencias_incidentes_ciclo_check', $$ciclo > 0$$),
        ('experiencias_incidentes', 'experiencias_incidentes_resolucion_check',
         $$resolucion IN ('INFRACCION_CONFIRMADA','SIN_INFRACCION','CONTENIDO_ELIMINADO')$$),
        ('experiencias_incidentes', 'ck_experiencia_incidente_cierre',
         $$(estado = 'CERRADO' AND resolucion IS NOT NULL AND huella_revisada IS NOT NULL
              AND version_revisada IS NOT NULL AND cerrada_en IS NOT NULL)
            OR (estado <> 'CERRADO' AND resolucion IS NULL AND huella_revisada IS NULL
              AND version_revisada IS NULL AND cerrada_en IS NULL)$$),
        ('experiencias_denuncias', 'experiencias_denuncias_ciclo_check', $$ciclo > 0$$),
        ('experiencias_denuncias', 'experiencias_denuncias_motivo_check',
         $$motivo IN ('SPAM','ACOSO','ODIO','VIOLENCIA','CONTENIDO_SEXUAL','FRAUDE','OTRO')$$),
        ('experiencias_eventos_moderacion', 'experiencias_eventos_moderacion_origen_check',
         $$origen IN ('USUARIO','ADMIN','SISTEMA','IA')$$),
        -- Accion ya se actualiza con el SQL de evidencia_revelada.
        -- sql/20261021_experiencias_moderacion_ia_preparacion.sql.
        ('experiencias_evaluaciones_ia', 'experiencias_evaluaciones_ia_tipo_check',
         $$tipo IN ('TEXTO_PUBLICACION','TEXTO_COMENTARIO','IMAGEN')$$),
        ('experiencias_evaluaciones_ia', 'experiencias_evaluaciones_ia_estado_check',
         $$estado IN ('PENDIENTE','EN_PROCESO','COMPLETADA','OBSOLETA')$$),
        ('experiencias_evaluaciones_ia', 'experiencias_evaluaciones_ia_decision_check',
         $$decision IN ('APROBADO','REVISION','BLOQUEADO')$$),
        ('experiencias_evaluaciones_ia', 'experiencias_evaluaciones_ia_intentos_check', $$intentos >= 0$$),
        ('experiencias_evaluaciones_ia', 'ck_experiencia_evaluacion_entrada',
         $$(tipo = 'IMAGEN' AND fotografia_id IS NOT NULL AND archivo_imagen IS NOT NULL
              AND texto IS NULL AND comentario_id IS NULL)
            OR (tipo = 'TEXTO_PUBLICACION' AND texto IS NOT NULL AND comentario_id IS NULL
              AND fotografia_id IS NULL AND archivo_imagen IS NULL)
            OR (tipo = 'TEXTO_COMENTARIO' AND texto IS NOT NULL AND comentario_id IS NOT NULL
              AND fotografia_id IS NULL AND archivo_imagen IS NULL)$$),
        ('experiencias_evaluaciones_ia', 'ck_experiencia_evaluacion_resultado',
         $$(estado IN ('PENDIENTE','EN_PROCESO') AND decision IS NULL)
            OR (estado = 'COMPLETADA' AND decision IS NOT NULL AND evaluada_en IS NOT NULL
              AND modelo_respuesta IS NOT NULL AND marcado IS NOT NULL)
            OR estado = 'OBSOLETA'$$),
        ('experiencias_evaluaciones_ia', 'ck_experiencia_evaluacion_reserva',
         $$(estado = 'EN_PROCESO' AND token IS NOT NULL AND vence_en IS NOT NULL AND iniciada_en IS NOT NULL)
            OR (estado <> 'EN_PROCESO' AND token IS NULL AND vence_en IS NULL)$$),
        ('experiencias_evaluaciones_ia', 'ck_experiencia_evaluacion_aplicacion',
         $$aplicada_en IS NULL OR (estado = 'COMPLETADA' AND decision = 'BLOQUEADO')$$),
        ('experiencias_evaluaciones_ia_categorias', 'experiencias_evaluaciones_ia_categorias_puntuacion_check',
         $$puntuacion >= 0 AND puntuacion <= 1 AND puntuacion <> 'NaN'::double precision$$),
        -- sql/20261022_experiencias_contextual_groq.sql.
        ('experiencias_evaluaciones_contextuales', 'ck_contextual_estado',
         $$estado IN ('PENDIENTE','EN_PROCESO','COMPLETADA','OBSOLETA','ADMIN_PRIORITARIO','SUSPENDIDA')$$),
        ('experiencias_evaluaciones_contextuales', 'ck_contextual_final',
         $$decision_final IN ('APROBADO','REVISION','BLOQUEADO')$$),
        ('experiencias_evaluaciones_contextuales', 'ck_contextual_decision',
         $$decision_contextual IS NULL OR decision_contextual IN ('APROBADO','REVISION','BLOQUEADO')$$),
        ('experiencias_evaluaciones_contextuales', 'ck_contextual_intentos', $$intentos >= 0$$),
        ('experiencias_evaluaciones_contextuales', 'ck_contextual_fallos', $$fallos >= 0$$)
    ) AS originales(tabla, nombre, expresion)
    LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_constraint
                       WHERE conrelid = to_regclass('public.' || regla.tabla)
                         AND conname = regla.nombre) THEN
            EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%s)',
                           regla.tabla, regla.nombre, regla.expresion);
        END IF;
    END LOOP;
END $restricciones$;

-- Hibernate debe haber creado las claves primarias/foraneas/unicas anotadas.
-- La PK del mapa es explicita en el SQL original de moderacion IA.
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = 'public.experiencias_evaluaciones_ia_categorias'::regclass
                     AND contype = 'p') THEN
        ALTER TABLE public.experiencias_evaluaciones_ia_categorias
            ADD PRIMARY KEY (evaluacion_id, categoria);
    END IF;
END $$;
COMMIT;
