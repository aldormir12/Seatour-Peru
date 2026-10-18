package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.model.experiencias.PublicacionExperiencia;
import com.seatour.seatour.service.NotificacionService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@Transactional(propagation = Propagation.MANDATORY)
public class AvisoExperienciaService {
    private final NotificacionService notificaciones;
    public AvisoExperienciaService(NotificacionService notificaciones) { this.notificaciones = notificaciones; }

    public void meGusta(PublicacionExperiencia publicacion, LoginRespuesta actor) {
        avisar(publicacion, actor, "EXPERIENCIA_ME_GUSTA", actor.id(),
                "Tu experiencia recibió un me gusta", "Una persona indicó que le gusta tu publicación.");
    }
    public void comentario(PublicacionExperiencia publicacion, LoginRespuesta actor, Long comentarioId) {
        avisar(publicacion, actor, "EXPERIENCIA_COMENTARIO", comentarioId,
                "Nuevo comentario en tu experiencia", "Una persona comentó tu publicación.");
    }
    private void avisar(PublicacionExperiencia publicacion, LoginRespuesta actor, String tipo,
            Long eventoId, String titulo, String mensaje) {
        Long autorId = publicacion.getReserva().getCliente().getId();
        if (autorId.equals(actor.id())) return;
        // La clave de like sobrevive al quitarlo: volver a dar like no genera spam.
        String clave = tipo + ":" + publicacion.getId() + ":" + eventoId;
        notificaciones.generar(autorId, clave, tipo, titulo, mensaje);
    }
}
