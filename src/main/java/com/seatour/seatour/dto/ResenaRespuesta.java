package com.seatour.seatour.dto;

import com.seatour.seatour.model.Resena;
import java.time.Instant;

public record ResenaRespuesta(Long id, Long tourId, int puntuacion, String comentario, Instant creadaEn,
        String clienteNombre, Long clienteId, Long reservaId) {
    public static ResenaRespuesta desde(Resena resena) {
        return new ResenaRespuesta(resena.getId(), resena.getTour().getId(),
                resena.getPuntuacion(), resena.getComentario(), resena.getCreadaEn(),
                resena.getReserva().getCliente().getNombre(),
                resena.getReserva().getCliente().getId(), resena.getReserva().getId());
    }
}
