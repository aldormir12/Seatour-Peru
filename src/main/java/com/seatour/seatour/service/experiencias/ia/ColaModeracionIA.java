package com.seatour.seatour.service.experiencias.ia;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;

/** Outbox transaccional: un trabajo por objetivo, acumulando cambios incluso con IA apagada. */
@Service
@Transactional
public class ColaModeracionIA {
    public record Trabajo(String clave, Long publicacionId, Long comentarioId, long revision, UUID token, int intentos) {}
    private final JdbcTemplate jdbc;
    private final ConfiguracionModeracionIA config;
    public ColaModeracionIA(JdbcTemplate jdbc, ConfiguracionModeracionIA config) { this.jdbc = jdbc; this.config = config; }
    public void registrar(Long publicacionId, Long comentarioId) {
        String clave = (comentarioId == null ? "PUBLICACION:" + publicacionId : "COMENTARIO:" + comentarioId);
        jdbc.update("""
                INSERT INTO experiencias_ia_cola (clave, publicacion_id, comentario_id)
                VALUES (?, ?, ?)
                ON CONFLICT (clave) DO UPDATE SET revision = experiencias_ia_cola.revision + 1,
                    intentos = 0, agotado = false, token = NULL, vence_en = NULL,
                    disponible_en = CURRENT_TIMESTAMP, ultimo_error = NULL
                """, clave, publicacionId, comentarioId);
    }
    public Trabajo tomar() {
        UUID token = UUID.randomUUID();
        var filas = jdbc.query("""
                WITH siguiente AS (
                    SELECT clave FROM experiencias_ia_cola
                    WHERE revision > procesada AND NOT agotado AND disponible_en <= CURRENT_TIMESTAMP
                      AND (token IS NULL OR vence_en <= CURRENT_TIMESTAMP)
                    ORDER BY disponible_en, clave FOR UPDATE SKIP LOCKED LIMIT 1
                )
                UPDATE experiencias_ia_cola c SET token = ?, vence_en = CURRENT_TIMESTAMP + interval '5 minutes',
                    intentos = intentos + 1 FROM siguiente s WHERE c.clave = s.clave
                RETURNING c.clave, c.publicacion_id, c.comentario_id, c.revision, c.intentos
                """, (rs, n) -> new Trabajo(rs.getString(1), rs.getLong(2), rs.getObject(3, Long.class),
                    rs.getLong(4), token, rs.getInt(5)), token);
        if (filas.isEmpty()) return null;
        Trabajo trabajo = filas.getFirst();
        // También limita recuperaciones tras un proceso que muere repetidamente sin registrar el fallo.
        if (trabajo.intentos() > config.getMaxIntentos()) { fallar(trabajo); return null; }
        return trabajo;
    }
    public void completar(Trabajo t) {
        jdbc.update("""
                UPDATE experiencias_ia_cola SET procesada = revision, token = NULL, vence_en = NULL,
                    ultimo_error = NULL WHERE clave = ? AND revision = ? AND token = ?
                """, t.clave(), t.revision(), t.token());
    }
    public void fallar(Trabajo t) {
        jdbc.update("""
                UPDATE experiencias_ia_cola SET token = NULL, vence_en = NULL, agotado = ?,
                    disponible_en = CURRENT_TIMESTAMP + (? * interval '1 second'),
                    ultimo_error = 'PREPARACION_FALLIDA' WHERE clave = ? AND revision = ? AND token = ?
                """, t.intentos() >= config.getMaxIntentos(), Math.min(3600, 30L << Math.min(6, t.intentos())),
                    t.clave(), t.revision(), t.token());
    }
    @Transactional(readOnly = true)
    public List<Long> pendientes() {
        return jdbc.queryForList("""
                SELECT id FROM experiencias_evaluaciones_ia WHERE NOT reintentos_agotados AND aplicada_en IS NULL
                AND ((estado = 'PENDIENTE' AND (reintentar_en IS NULL OR reintentar_en <= CURRENT_TIMESTAMP))
                  OR (estado = 'EN_PROCESO' AND vence_en <= CURRENT_TIMESTAMP))
                ORDER BY solicitada_en, id LIMIT ?
                """, Long.class, config.getLote());
    }
}
