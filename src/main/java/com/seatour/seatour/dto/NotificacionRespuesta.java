package com.seatour.seatour.dto;

import com.seatour.seatour.model.Notificacion;
import java.time.Instant;

public record NotificacionRespuesta(Long id, String tipo, String titulo, String mensaje,
        Instant creadaEn, boolean leida, Instant leidaEn, Long publicacionId, Long reservaId, Long salidaId) {
    public NotificacionRespuesta(Long id, String tipo, String titulo, String mensaje,
            Instant creadaEn, boolean leida, Instant leidaEn) {
        this(id, tipo, titulo, mensaje, creadaEn, leida, leidaEn, null, null, null);
    }
    public NotificacionRespuesta(Long id, String tipo, String titulo, String mensaje,
            Instant creadaEn, boolean leida, Instant leidaEn, Long publicacionId) {
        this(id, tipo, titulo, mensaje, creadaEn, leida, leidaEn, publicacionId, null, null);
    }
    public static NotificacionRespuesta desde(Notificacion notificacion) {
        return new NotificacionRespuesta(notificacion.getId(), notificacion.getTipo(),
                notificacion.getTitulo(), mensajeVisible(notificacion), notificacion.getCreadaEn(),
                notificacion.isLeida(), notificacion.getLeidaEn(), notificacion.getPublicacionExperienciaId(),
                notificacion.getReservaId(), notificacion.getSalidaId());
    }

    private static String mensajeVisible(Notificacion notificacion) {
        // Los avisos anteriores conservan su texto persistido; solo se adapta su presentación.
        if (notificacion.getTipo() != null && notificacion.getTipo().startsWith("RESERVA_MODIFICADA")) {
            return "Los pasajeros y adicionales de tu reserva fueron actualizados. Consulta el nuevo importe en tu reserva.";
        }
        return notificacion.getMensaje();
    }
}
