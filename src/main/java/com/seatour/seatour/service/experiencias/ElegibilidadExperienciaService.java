package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.model.*;
import com.seatour.seatour.repository.ReservaRepository;
import com.seatour.seatour.repository.experiencias.PublicacionExperienciaRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Autoriza una nueva publicación; no crea contenido ni modifica reservas. */
@Service
public class ElegibilidadExperienciaService {
    private final ReservaRepository reservas;
    private final PublicacionExperienciaRepository publicaciones;

    public ElegibilidadExperienciaService(ReservaRepository reservas, PublicacionExperienciaRepository publicaciones) {
        this.reservas = reservas;
        this.publicaciones = publicaciones;
    }

    @Transactional(readOnly = true)
    public java.util.List<Long> reservasDisponibles(LoginRespuesta actor) {
        if (actor == null || actor.id() == null)
            throw error(HttpStatus.UNAUTHORIZED, "Inicia sesión para publicar");
        if (!"CLIENTE".equals(actor.rol()))
            throw error(HttpStatus.FORBIDDEN, "Solo los clientes pueden publicar experiencias");
        return reservas.idsDisponiblesParaExperiencia(actor.id());
    }

    /**
     * El futuro servicio de creación debe invocarlo dentro de su transacción de escritura
     * y persistir antes de confirmar: así conserva el bloqueo hasta crear la publicación.
     * El índice parcial PostgreSQL es la última defensa ante inserciones concurrentes.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public Reserva exigirParaPublicar(Long reservaId, LoginRespuesta actor) {
        if (actor == null || actor.id() == null)
            throw error(HttpStatus.UNAUTHORIZED, "Inicia sesión para publicar");
        if (!"CLIENTE".equals(actor.rol()))
            throw error(HttpStatus.FORBIDDEN, "Solo los clientes pueden publicar experiencias");
        if (reservaId == null || reservaId <= 0)
            throw error(HttpStatus.BAD_REQUEST, "Selecciona una reserva válida");
        var reserva = reservas.bloquearPorId(reservaId)
                .orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Reserva no encontrada"));
        if (!reserva.getCliente().getId().equals(actor.id()))
            throw error(HttpStatus.NOT_FOUND, "Reserva no encontrada");
        if (reserva.getEstado() != EstadoReserva.CONFIRMADA)
            throw error(HttpStatus.CONFLICT, "Solo puedes publicar con una reserva confirmada");
        if (reserva.getSalida().getEstado() != EstadoSalida.COMPLETADA)
            throw error(HttpStatus.CONFLICT, "La salida debe estar completada para publicar");
        if (publicaciones.existsByReserva_IdAndEliminadaEnIsNull(reservaId))
            throw error(HttpStatus.CONFLICT, "Esta reserva ya tiene una publicación activa");
        return reserva;
    }

    private static ResponseStatusException error(HttpStatus estado, String mensaje) {
        return new ResponseStatusException(estado, mensaje);
    }
}
