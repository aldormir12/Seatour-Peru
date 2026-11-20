package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.model.experiencias.PublicacionExperiencia;
import com.seatour.seatour.repository.ReservaRepository;
import com.seatour.seatour.repository.experiencias.PublicacionExperienciaRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@Service
public class PropiedadPublicacionService {
    private final PublicacionExperienciaRepository publicaciones;
    private final ReservaRepository reservas;
    public PropiedadPublicacionService(PublicacionExperienciaRepository publicaciones, ReservaRepository reservas) {
        this.publicaciones = publicaciones;
        this.reservas = reservas;
    }

    /** Orden de bloqueos común con creación: reserva primero, publicación después. */
    @Transactional(propagation = Propagation.MANDATORY)
    public PublicacionExperiencia bloquearPropia(Long id, LoginRespuesta actor) {
        if (actor == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Inicia sesión");
        if (!"CLIENTE".equals(actor.rol()))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Solo el cliente autor puede modificar esta publicación");
        var publicacion = bloquear(id);
        if (!publicacion.getReserva().getCliente().getId().equals(actor.id())) throw noEncontrada();
        return publicacion;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public PublicacionExperiencia bloquear(Long id) {
        validarId(id);
        Long reservaId = publicaciones.buscarReservaId(id).orElseThrow(PropiedadPublicacionService::noEncontrada);
        reservas.bloquearPorId(reservaId).orElseThrow(PropiedadPublicacionService::noEncontrada);
        return publicaciones.bloquearPorId(id).orElseThrow(PropiedadPublicacionService::noEncontrada);
    }

    public static void exigirAutenticado(LoginRespuesta actor) {
        if (actor == null || actor.id() == null || actor.id() <= 0)
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Inicia sesión para interactuar");
    }

    public static void exigirVisible(PublicacionExperiencia publicacion) {
        exigirActiva(publicacion);
        if (publicacion.isOculta() || publicacion.isRetenidaIA()) throw noEncontrada();
    }

    public static void validarId(Long id) {
        if (id == null || id <= 0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El identificador debe ser positivo");
    }
    public static ResponseStatusException noEncontrada() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Publicación no encontrada");
    }
    public static void exigirActiva(PublicacionExperiencia publicacion) {
        if (publicacion.getEliminadaEn() != null) throw noEncontrada();
    }
}
