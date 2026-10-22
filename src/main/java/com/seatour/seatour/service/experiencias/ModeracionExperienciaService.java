package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.dto.experiencias.*;
import com.seatour.seatour.repository.experiencias.*;
import jakarta.validation.Valid;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.server.ResponseStatusException;
import java.util.List;
import com.seatour.seatour.model.experiencias.*;
import com.seatour.seatour.service.experiencias.ia.ConfiguracionModeracionIA;

@Service
@Validated
@Transactional
public class ModeracionExperienciaService {
    private final PublicacionExperienciaRepository publicaciones;
    private final ComentarioExperienciaRepository comentarios;
    private final PropiedadPublicacionService bloqueos;
    private final PublicacionRespuestaService respuestas;
    private final AuditoriaModeracionExperienciaService auditoria;
    private final ConfiguracionModeracionIA configIA;
    private final AvisosPreventivosService avisosPreventivos;
    public ModeracionExperienciaService(PublicacionExperienciaRepository publicaciones,
            ComentarioExperienciaRepository comentarios, PropiedadPublicacionService bloqueos,
            PublicacionRespuestaService respuestas, AuditoriaModeracionExperienciaService auditoria,
            ConfiguracionModeracionIA configIA, AvisosPreventivosService avisosPreventivos) {
        this.publicaciones = publicaciones; this.comentarios = comentarios;
        this.bloqueos = bloqueos; this.respuestas = respuestas;
        this.auditoria = auditoria;
        this.configIA = configIA;
        this.avisosPreventivos = avisosPreventivos;
    }
    @Transactional(readOnly = true)
    public List<PublicacionModeracionRespuesta> listar(int pagina, int tamanio, LoginRespuesta actor) {
        exigirAdmin(actor);
        ComentarioExperienciaService.validarPagina(pagina, tamanio);
        var entidades = publicaciones.findByEliminadaEnIsNullOrderByCreadaEnDescIdDesc(PageRequest.of(pagina, tamanio)).getContent();
        var dtos = respuestas.convertir(entidades);
        return java.util.stream.IntStream.range(0, entidades.size())
                .mapToObj(i -> new PublicacionModeracionRespuesta(dtos.get(i), entidades.get(i).isOculta())).toList();
    }
    @Transactional(readOnly = true)
    public List<ComentarioModeracionRespuesta> listarComentarios(Long id, int pagina, int tamanio, LoginRespuesta actor) {
        exigirAdmin(actor);
        PropiedadPublicacionService.validarId(id);
        ComentarioExperienciaService.validarPagina(pagina, tamanio);
        var publicacion = publicaciones.findById(id).orElseThrow(PropiedadPublicacionService::noEncontrada);
        PropiedadPublicacionService.exigirActiva(publicacion);
        return comentarios.findByPublicacion_IdAndEliminadaEnIsNullOrderByCreadaEnAscIdAsc(
                id, PageRequest.of(pagina, tamanio)).getContent().stream()
                .map(c -> new ComentarioModeracionRespuesta(ComentarioExperienciaService.respuesta(c), c.isOculto())).toList();
    }
    public PublicacionModeracionRespuesta publicacion(Long id, @Valid ModeracionSolicitud datos, LoginRespuesta actor) {
        exigirAdmin(actor);
        var publicacion = bloqueos.bloquear(id);
        PropiedadPublicacionService.exigirActiva(publicacion);
        exigirVersion(publicacion.getVersion(), datos.version());
        if (!datos.oculto()) aprobarRetencion(publicacion, null, actor);
        boolean anterior = cambiarVisibilidad(publicacion, null, datos.oculto());
        auditoria.cambio(publicacion, null, anterior, publicacion.isOculta(), actor);
        avisosPreventivos.publicarAvisos(publicacion);
        return new PublicacionModeracionRespuesta(respuestas.convertir(List.of(publicacion)).getFirst(), publicacion.isOculta());
    }
    public ComentarioModeracionRespuesta comentario(Long id, Long comentarioId,
            @Valid ModeracionSolicitud datos, LoginRespuesta actor) {
        exigirAdmin(actor);
        PropiedadPublicacionService.validarId(comentarioId);
        PropiedadPublicacionService.exigirActiva(bloqueos.bloquear(id));
        var comentario = comentarios.findByIdAndPublicacion_Id(comentarioId, id)
                .filter(c -> c.getEliminadaEn() == null)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Comentario no encontrado"));
        exigirVersion(comentario.getVersion(), datos.version());
        if (!datos.oculto()) aprobarRetencion(comentario.getPublicacion(), comentario, actor);
        boolean anterior = cambiarVisibilidad(comentario.getPublicacion(), comentario, datos.oculto());
        auditoria.cambio(comentario.getPublicacion(), comentario, anterior, comentario.isOculto(), actor);
        avisosPreventivos.publicarAvisos(comentario.getPublicacion());
        return new ComentarioModeracionRespuesta(ComentarioExperienciaService.respuesta(comentario), comentario.isOculto());
    }
    /** Solo la capa interna de evaluaciones, bajo el mismo bloqueo, puede solicitar una ocultación IA. */
    void ocultarPorIA(EvaluacionModeracionIA evaluacion) {
        if (!configIA.isEvaluacionHabilitada() || !configIA.isAccionesAutomaticasHabilitadas()
                || !configIA.isPoliticaCalibrada() || evaluacion.getEstado() != EvaluacionModeracionIA.Estado.COMPLETADA
                || evaluacion.getDecision() != EvaluacionModeracionIA.Decision.BLOQUEADO)
            throw new IllegalStateException("Las acciones IA no están habilitadas o la evaluación no permite bloquear");
        var publicacion = evaluacion.getPublicacion();
        var comentario = evaluacion.getComentario();
        PropiedadPublicacionService.exigirVisible(publicacion);
        exigirVersion(publicacion.getVersion(), evaluacion.getVersionPublicacion());
        if (comentario != null) {
            exigirVersion(comentario.getVersion(), evaluacion.getVersionContenido());
            if (comentario.getEliminadaEn() != null || comentario.isOculto())
                throw new ResponseStatusException(HttpStatus.CONFLICT, "El comentario ya no está visible");
        }
        boolean anterior = cambiarVisibilidad(publicacion, comentario, true);
        auditoria.cambioIA(publicacion, comentario, anterior, true, evaluacion);
    }
    private boolean cambiarVisibilidad(PublicacionExperiencia publicacion, ComentarioExperiencia comentario, boolean oculto) {
        boolean anterior = comentario == null ? publicacion.isOculta() : comentario.isOculto();
        if (anterior != oculto) {
            if (comentario == null) publicacion.cambiarVisibilidad(oculto);
            else comentario.cambiarVisibilidad(oculto);
        }
        if (comentario == null) publicaciones.flush();
        else comentarios.flush();
        return anterior;
    }
    /** Salida ADMIN explícita incluso si nunca hubo ocultación y los proveedores están apagados. */
    public void aprobarRetencion(PublicacionExperiencia p, ComentarioExperiencia c, LoginRespuesta actor) {
        exigirAdmin(actor);
        if (c == null ? p.isRetenidaIA() : c.isRetenidaIA()) {
            if (c == null) p.estadoPreventivo(EstadoPublicacionIA.PUBLICADO);
            else c.estadoPreventivo(EstadoPublicacionIA.PUBLICADO);
            auditoria.liberacionPreventiva(p, c, actor);
            avisosPreventivos.publicarAvisos(p);
        }
    }
    private static void exigirAdmin(LoginRespuesta actor) {
        PropiedadPublicacionService.exigirAutenticado(actor);
        if (!"ADMIN".equals(actor.rol()))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Solo ADMIN puede moderar experiencias");
    }
    private static void exigirVersion(long actual, long enviada) {
        if (actual != enviada)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "El contenido cambió. Consulta su versión actual antes de moderar");
    }
}
