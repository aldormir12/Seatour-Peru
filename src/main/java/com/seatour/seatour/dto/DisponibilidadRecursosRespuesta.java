package com.seatour.seatour.dto;

import java.time.LocalDateTime;
import java.util.List;

/** Instantánea de disponibilidad; no reserva ni bloquea recursos. */
public record DisponibilidadRecursosRespuesta(
        Long tourId, LocalDateTime inicio, LocalDateTime finTour,
        LocalDateTime finOcupacionEmbarcacion, String zonaHoraria,
        List<Operador> operadores, List<Embarcacion> embarcaciones) {

    public record Operador(Long id, String nombre, String apellido, boolean activo,
            boolean disponible, boolean ocupado, String motivo) {}

    public record Embarcacion(Long id, String nombre, Integer capacidad, boolean activo,
            boolean disponible, boolean ocupado, String motivo) {}
}
