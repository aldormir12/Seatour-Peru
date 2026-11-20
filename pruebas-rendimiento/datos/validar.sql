-- Estas aserciones se ejecutan dentro de la transaccion de siembra y al verificar.
CREATE TEMP TABLE fixture_checks (nombre text PRIMARY KEY, correcto boolean NOT NULL);
INSERT INTO fixture_checks VALUES
('identidad_aislada', current_database()='seatour_perf_db' AND current_user='seatour_perf_user'),
('usuarios_ficticios', NOT EXISTS (SELECT 1 FROM usuarios WHERE correo !~ '^(admin|operador|cliente)[0-9]{6}@seatour-perf\.example\.invalid$' OR length(password)<>96 OR NOT activo)),
('tres_roles', (SELECT count(DISTINCT r.nombre) FROM usuarios u JOIN roles r ON r.id=u.rol_id)=3),
('roles_reservas_operadores', NOT EXISTS (
 SELECT 1 FROM reservas r JOIN usuarios u ON u.id=r.cliente_id JOIN roles p ON p.id=u.rol_id WHERE p.nombre<>'CLIENTE'
 UNION ALL SELECT 1 FROM salidas_programadas s JOIN usuarios u ON u.id=s.operador_id JOIN roles p ON p.id=u.rol_id WHERE p.nombre<>'OPERADOR')),
('capacidad_y_cupos', NOT EXISTS (
 SELECT 1 FROM salidas_programadas s JOIN embarcaciones e ON e.id=s.embarcacion_id
 LEFT JOIN (SELECT salida_id,sum(pasajeros) n FROM reservas WHERE estado IN ('PENDIENTE','CONFIRMADA') GROUP BY salida_id) r ON r.salida_id=s.id
 WHERE e.capacidad NOT BETWEEN 1 AND 100 OR s.cupos_disponibles<0 OR s.cupos_disponibles+coalesce(r.n,0)<>e.capacidad)),
('reservas_no_duplicadas', NOT EXISTS (SELECT 1 FROM reservas WHERE estado IN ('PENDIENTE','CONFIRMADA') GROUP BY cliente_id,salida_id HAVING count(*)>1)),
('pasajeros_y_tarifas', NOT EXISTS (
 SELECT 1 FROM reservas r WHERE ninos<0 OR adultos<0 OR adultos_mayores<0 OR pasajeros<>ninos+adultos+adultos_mayores OR pasajeros<1
 OR precio_total<>round(precio_unitario*.70,2)*ninos+precio_unitario*adultos+round(precio_unitario*.80,2)*adultos_mayores+subtotal_adicionales)),
('adicionales_coherentes', NOT EXISTS (
 SELECT 1 FROM reserva_adicionales a JOIN reservas r ON r.id=a.reserva_id
 WHERE a.subtotal<>a.cantidad*a.precio_unitario OR a.cantidad<>CASE WHEN a.tipo_cobro='POR_PERSONA' THEN r.pasajeros ELSE 1 END
 OR NOT EXISTS (SELECT 1 FROM tour_adicionales t JOIN salidas_programadas s ON s.tour_id=t.tour_id WHERE s.id=r.salida_id AND t.adicional_id=a.adicional_id)
 UNION ALL SELECT 1 FROM reservas r LEFT JOIN (SELECT reserva_id,sum(subtotal) n FROM reserva_adicionales GROUP BY reserva_id) a ON a.reserva_id=r.id
 WHERE r.subtotal_adicionales<>coalesce(a.n,0))),
('pagos_y_estados', NOT EXISTS (
 SELECT 1 FROM pagos p JOIN reservas r ON r.id=p.reserva_id WHERE p.monto<>r.precio_total
 OR (p.estado='APROBADO' AND (p.reserva_aprobada_id<>r.id OR r.confirmada_en IS NULL))
 OR (p.estado='RECHAZADO' AND p.reserva_aprobada_id IS NOT NULL)
 UNION ALL SELECT 1 FROM reservas r WHERE estado='CONFIRMADA' AND NOT EXISTS (SELECT 1 FROM pagos p WHERE p.reserva_id=r.id AND p.estado='APROBADO'))),
('fechas_reservas', NOT EXISTS (
 SELECT 1 FROM reservas WHERE vence_en<>creada_en+interval '15 minutes' OR confirmada_en<creada_en OR cancelada_en<creada_en
 OR (estado='PENDIENTE' AND (confirmada_en IS NOT NULL OR cancelada_en IS NOT NULL))
 OR (estado='CONFIRMADA' AND (confirmada_en IS NULL OR cancelada_en IS NOT NULL))
 OR (estado='CANCELADA' AND cancelada_en IS NULL)
 OR (vencida AND (estado<>'CANCELADA' OR cancelada_en<vence_en)))),
('horarios_y_estados_salidas', NOT EXISTS (
 SELECT 1 FROM salidas_programadas s JOIN tours t ON t.id=s.tour_id WHERE hora_salida<'06:00' OR hora_salida>'19:00'
 OR (estado='COMPLETADA' AND (inicio_real IS NULL OR fin_real IS NULL OR fin_real<fecha+hora_salida+t.duracion_minutos*interval '1 minute'))
 OR (estado='CANCELADA' AND (motivo_cancelacion IS NULL OR fecha_cancelacion IS NULL))
 OR (estado IN ('CANCELADA','NO_REALIZADA') AND EXISTS (SELECT 1 FROM reservas r WHERE r.salida_id=s.id AND r.estado<>'CANCELADA')))),
('sin_solapamiento_embarcacion_operador', NOT EXISTS (
 SELECT 1 FROM (
 SELECT s.*, fecha+hora_salida inicio,
 lag(fecha+hora_salida+t.duracion_minutos*interval '1 minute'+interval '60 minutes') OVER (PARTITION BY embarcacion_id ORDER BY fecha,hora_salida,s.id) fin_anterior
 FROM salidas_programadas s JOIN tours t ON t.id=s.tour_id WHERE s.estado NOT IN ('CANCELADA','NO_REALIZADA')) x WHERE inicio<fin_anterior)
 AND NOT EXISTS (
 SELECT 1 FROM (
 SELECT s.*, fecha+hora_salida inicio,
 lag(fecha+hora_salida+t.duracion_minutos*interval '1 minute') OVER (PARTITION BY operador_id ORDER BY fecha,hora_salida,s.id) fin_anterior
 FROM salidas_programadas s JOIN tours t ON t.id=s.tour_id WHERE s.estado NOT IN ('CANCELADA','NO_REALIZADA')) x WHERE inicio<fin_anterior)),
('experiencias_elegibles', NOT EXISTS (
 SELECT 1 FROM experiencias_publicaciones p JOIN reservas r ON r.id=p.reserva_id JOIN salidas_programadas s ON s.id=r.salida_id
 WHERE r.estado<>'CONFIRMADA' OR s.estado<>'COMPLETADA' OR p.creada_en<(s.fin_real AT TIME ZONE 'America/Lima')
 OR p.actualizada_en<p.creada_en OR length(btrim(p.descripcion)) NOT BETWEEN 1 AND 1000)),
('resenas_elegibles', NOT EXISTS (
 SELECT 1 FROM resenas x JOIN reservas r ON r.id=x.reserva_id JOIN salidas_programadas s ON s.id=r.salida_id
 WHERE r.estado<>'CONFIRMADA' OR s.estado<>'COMPLETADA' OR x.tour_id<>s.tour_id OR x.puntuacion NOT BETWEEN 1 AND 5
 OR x.creada_en<(s.fin_real AT TIME ZONE 'America/Lima'))),
('respuestas_mismo_hilo', NOT EXISTS (
 SELECT 1 FROM experiencias_comentarios c LEFT JOIN experiencias_comentarios p ON p.id=c.principal_id
 LEFT JOIN experiencias_comentarios a ON a.id=c.en_respuesta_a_id
 WHERE length(btrim(c.texto)) NOT BETWEEN 1 AND 500 OR (c.principal_id IS NOT NULL AND
 (p.principal_id IS NOT NULL OR p.publicacion_id<>c.publicacion_id OR c.creada_en<p.creada_en))
 OR (c.en_respuesta_a_id IS NOT NULL AND (c.principal_id IS NULL OR a.publicacion_id<>c.publicacion_id OR coalesce(a.principal_id,a.id)<>c.principal_id)))),
('fotos_y_sha_ia', NOT EXISTS (
 SELECT 1 FROM experiencias_fotografias GROUP BY publicacion_id HAVING count(*)>5)
 AND NOT EXISTS (SELECT 1 FROM experiencias_evaluaciones_ia e LEFT JOIN experiencias_fotografias f ON f.id=e.fotografia_id
 WHERE e.tipo='IMAGEN' AND (f.id IS NULL OR f.publicacion_id<>e.publicacion_id OR f.archivo<>e.archivo_imagen))
 AND NOT EXISTS (SELECT 1 FROM experiencias_evaluaciones_ia WHERE texto IS NOT NULL AND huella_entrada<>encode(sha256(convert_to(texto,'UTF8')),'hex'))),
('ia_solo_simulada', NOT EXISTS (
 SELECT 1 FROM experiencias_evaluaciones_ia WHERE modelo<>'fixture-ia-sin-proveedor' OR politica<>'fixture-sintetica-v1' OR aplicada_en IS NOT NULL)
 AND NOT EXISTS (SELECT 1 FROM experiencias_evaluaciones_contextuales WHERE modelo<>'fixture-contextual-sin-proveedor' OR tokens_total<>0)),
('contexto_ia_corresponde', NOT EXISTS (
 SELECT 1 FROM experiencias_evaluaciones_ia e LEFT JOIN experiencias_comentarios c ON c.id=e.comentario_id
 WHERE e.tipo='TEXTO_COMENTARIO' AND (c.id IS NULL OR c.publicacion_id<>e.publicacion_id OR c.texto<>e.texto))),
('incidentes_y_auditoria', NOT EXISTS (
 SELECT 1 FROM experiencias_eventos_moderacion e JOIN experiencias_incidentes i ON i.id=e.incidente_id
 WHERE e.publicacion_id<>i.publicacion_id OR e.ciclo<>i.ciclo
 OR (e.origen='ADMIN' AND NOT EXISTS (SELECT 1 FROM usuarios u JOIN roles r ON r.id=u.rol_id WHERE u.id=e.actor_id AND r.nombre='ADMIN')))
 AND NOT EXISTS (SELECT 1 FROM experiencias_denuncias d JOIN experiencias_incidentes i ON i.id=d.incidente_id WHERE d.ciclo<>i.ciclo)
 AND NOT EXISTS (SELECT 1 FROM experiencias_incidentes i WHERE NOT EXISTS (
 SELECT 1 FROM experiencias_eventos_moderacion e WHERE e.incidente_id=i.id AND e.estado_nuevo=i.estado))),
('notificaciones_y_claves', NOT EXISTS (
 SELECT 1 FROM notificaciones WHERE leida_en<creada_en OR clave_deduplicacion !~ '^(RESERVA_(CREADA|CONFIRMADA|CANCELADA):[0-9]+|EXPERIENCIA_COMENTARIO:[0-9]+:[0-9]+)$'));
DO $checks$
DECLARE fallas text;
BEGIN
 SELECT string_agg(nombre,', ') INTO fallas FROM fixture_checks WHERE NOT correcto;
 IF fallas IS NOT NULL THEN RAISE EXCEPTION 'Integridad sintetica: %',fallas; END IF;
END $checks$;
SELECT json_object_agg(nombre,correcto) FROM fixture_checks;
