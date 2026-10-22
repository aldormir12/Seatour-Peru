package com.seatour.seatour.service.experiencias.ia;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.sql.Timestamp;
import java.time.*;
import java.time.temporal.ChronoUnit;

/** Presupuesto compartido por todos los workers; nunca mantiene una transacción durante HTTP. */
@Service
@Transactional
public class CuotaModeracionIA {
    private final JdbcTemplate jdbc;
    private final ConfiguracionModeracionIA config;
    public CuotaModeracionIA(JdbcTemplate jdbc, ConfiguracionModeracionIA config) { this.jdbc = jdbc; this.config = config; }
    /** null = reservado; fecha = no enviar hasta entonces. Cuenta intentos, no tokens ni aprobaciones. */
    public Instant reservar() {
        return jdbc.queryForObject("SELECT *, clock_timestamp() AS ahora FROM experiencias_ia_cuota WHERE id = 1 FOR UPDATE",
                (rs, n) -> {
                    Instant ahora = rs.getTimestamp("ahora").toInstant();
                    Instant minuto = ahora.truncatedTo(ChronoUnit.MINUTES);
                    LocalDate dia = ahora.atZone(ZoneOffset.UTC).toLocalDate();
                    int porMinuto = minuto.equals(rs.getTimestamp("minuto").toInstant()) ? rs.getInt("solicitudes_minuto") : 0;
                    int porDia = dia.equals(rs.getDate("dia").toLocalDate()) ? rs.getInt("solicitudes_dia") : 0;
                    Timestamp bloqueo = rs.getTimestamp("bloqueada_hasta");
                    if (bloqueo != null && bloqueo.toInstant().isAfter(ahora)) return bloqueo.toInstant();
                    if (porDia >= config.getSolicitudesPorDia()) return dia.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant();
                    if (porMinuto >= config.getSolicitudesPorMinuto()) return minuto.plusSeconds(60);
                    jdbc.update("""
                            UPDATE experiencias_ia_cuota SET minuto = ?, dia = ?, solicitudes_minuto = ?, solicitudes_dia = ? WHERE id = 1
                            """, Timestamp.from(minuto), java.sql.Date.valueOf(dia), porMinuto + 1, porDia + 1);
                    return null;
                });
    }
    public void pausar(long segundos) {
        jdbc.update("""
                UPDATE experiencias_ia_cuota SET bloqueada_hasta = GREATEST(COALESCE(bloqueada_hasta, CURRENT_TIMESTAMP),
                    CURRENT_TIMESTAMP + (? * interval '1 second')) WHERE id = 1
                """, Math.max(1, Math.min(86400, segundos)));
    }
}
