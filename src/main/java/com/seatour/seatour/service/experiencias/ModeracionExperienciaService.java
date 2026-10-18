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

@Service
@Validated
@Transactional
public class ModeracionExperienciaService {
    private final PublicacionExperienciaRepository publicaciones;
    private final ComentarioExperienciaRepository comentarios;
    private final PropiedadPublicacionService bloqueos;
    private final PublicacionRespuestaService respuestas;
    public ModeracionExperienciaService(PublicacionExperienciaRepository publicaciones,
            ComentarioExperienciaRepository comentarios, PropiedadPublicacionService bloqueos,
            PublicacionRespuestaService respuestas) {
        this.publicaciones = publicaciones; this.comentarios = comentarios;
        this.bloqueos = bloqueos; this.respuestas = respuestas;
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
        if (publicacion.isOculta() != datos.oculto()) publicacion.cambiarVisibilidad(datos.oculto());
        publicaciones.flush();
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
        if (comentario.isOculto() != datos.oculto()) comentario.cambiarVisibilidad(datos.oculto());
        comentarios.flush();
        return new ComentarioModeracionRespuesta(ComentarioExperienciaService.respuesta(comentario), comentario.isOculto());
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
