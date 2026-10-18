package com.seatour.seatour.repository.experiencias;

import java.time.Instant;

/** Una fila por persona, aunque tenga varios comentarios activos. */
public interface ParticipanteAvisoExperiencia {
    Long getUsuarioId();
    String getNombre();
    String getApellido();
    Instant getActividad();
}
