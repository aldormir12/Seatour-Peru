package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.model.experiencias.PublicacionExperiencia;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@Transactional(propagation = Propagation.MANDATORY)
public class AvisoExperienciaService {
    private final AgrupacionAvisoExperienciaService grupos;
    public AvisoExperienciaService(AgrupacionAvisoExperienciaService grupos) { this.grupos = grupos; }

    public void meGusta(PublicacionExperiencia publicacion, LoginRespuesta actor) {
        if (esAutor(publicacion, actor)) return;
        grupos.actualizar(publicacion, AgrupacionAvisoExperienciaService.ME_GUSTA, true);
    }
    public void comentario(PublicacionExperiencia publicacion, LoginRespuesta actor, Long comentarioId) {
        if (esAutor(publicacion, actor)) return;
        grupos.actualizar(publicacion, AgrupacionAvisoExperienciaService.COMENTARIO, true);
    }
    public void retirarMeGusta(PublicacionExperiencia publicacion) {
        grupos.actualizar(publicacion, AgrupacionAvisoExperienciaService.ME_GUSTA, false);
    }
    public void retirarComentario(PublicacionExperiencia publicacion) {
        grupos.actualizar(publicacion, AgrupacionAvisoExperienciaService.COMENTARIO, false);
    }
    private boolean esAutor(PublicacionExperiencia publicacion, LoginRespuesta actor) {
        return publicacion.getReserva().getCliente().getId().equals(actor.id());
    }
}
