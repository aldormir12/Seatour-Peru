package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.dto.experiencias.EstadoPreventivoRespuesta;
import com.seatour.seatour.repository.experiencias.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class EstadoPreventivoConsultaService {
    private final PublicacionExperienciaRepository publicaciones;
    private final ComentarioExperienciaRepository comentarios;
    public EstadoPreventivoConsultaService(PublicacionExperienciaRepository publicaciones, ComentarioExperienciaRepository comentarios) {
        this.publicaciones = publicaciones; this.comentarios = comentarios;
    }
    public EstadoPreventivoRespuesta consultar(Long id, Long comentarioId, LoginRespuesta actor) {
        PropiedadPublicacionService.exigirAutenticado(actor);
        PropiedadPublicacionService.validarId(id);
        var p = publicaciones.findById(id).orElseThrow(PropiedadPublicacionService::noEncontrada);
        if (comentarioId != null) PropiedadPublicacionService.validarId(comentarioId);
        var c = comentarioId == null ? null : comentarios.findByIdAndPublicacion_Id(comentarioId, id)
                .orElseThrow(PropiedadPublicacionService::noEncontrada);
        Long autor = c == null ? p.getReserva().getCliente().getId() : c.getAutor().getId();
        if (!"ADMIN".equals(actor.rol()) && !autor.equals(actor.id())) throw PropiedadPublicacionService.noEncontrada();
        boolean contextoRetenido = c != null && (p.isRetenidaIA() || (c.getPrincipal() != null && c.getPrincipal().isRetenidaIA()));
        boolean visible = p.getEliminadaEn() == null && !p.isOculta() && !p.isRetenidaIA()
                && (c == null || (c.getEliminadaEn() == null && !c.isOculto() && !c.isRetenidaIA()
                    && (c.getPrincipal() == null || (c.getPrincipal().getEliminadaEn() == null
                        && !c.getPrincipal().isOculto() && !c.getPrincipal().isRetenidaIA()))));
        return new EstadoPreventivoRespuesta(id, comentarioId, c == null ? p.getVersion() : c.getVersion(),
                c == null ? p.getEstadoPublicacionIA() : c.getEstadoPublicacionIA(),
                c == null ? p.isRetenidaIA() : c.isRetenidaIA(), c == null ? p.isOculta() : c.isOculto(), visible, contextoRetenido);
    }
}
