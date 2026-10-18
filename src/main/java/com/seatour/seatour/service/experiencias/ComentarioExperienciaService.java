package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.dto.experiencias.*;
import com.seatour.seatour.model.experiencias.ComentarioExperiencia;
import com.seatour.seatour.repository.UsuarioRepository;
import com.seatour.seatour.repository.experiencias.*;
import jakarta.validation.Valid;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.server.ResponseStatusException;

@Service
@Validated
@Transactional
public class ComentarioExperienciaService {
    private final ComentarioExperienciaRepository comentarios;
    private final PublicacionExperienciaRepository consultas;
    private final PropiedadPublicacionService publicaciones;
    private final UsuarioRepository usuarios;
    private final AvisoExperienciaService avisos;
    public ComentarioExperienciaService(ComentarioExperienciaRepository comentarios,
            PublicacionExperienciaRepository consultas, PropiedadPublicacionService publicaciones,
            UsuarioRepository usuarios, AvisoExperienciaService avisos) {
        this.comentarios = comentarios; this.consultas = consultas; this.publicaciones = publicaciones;
        this.usuarios = usuarios; this.avisos = avisos;
    }
    @Transactional(readOnly = true)
    public ComentariosPagina listar(Long id, int pagina, int tamanio) {
        PropiedadPublicacionService.validarId(id);
        validarPagina(pagina, tamanio);
        consultas.findByIdAndEliminadaEnIsNullAndOcultaFalse(id)
                .orElseThrow(PropiedadPublicacionService::noEncontrada);
        var resultado = comentarios.findByPublicacion_IdAndEliminadaEnIsNullAndOcultoFalseOrderByCreadaEnAscIdAsc(
                id, PageRequest.of(pagina, tamanio));
        return new ComentariosPagina(resultado.getContent().stream().map(ComentarioExperienciaService::respuesta).toList(),
                pagina, tamanio, resultado.hasNext());
    }
    public ComentarioRespuesta crear(Long id, @Valid ComentarioSolicitud datos, LoginRespuesta actor) {
        PropiedadPublicacionService.exigirAutenticado(actor);
        var publicacion = publicaciones.bloquear(id);
        PropiedadPublicacionService.exigirVisible(publicacion);
        var comentario = comentarios.saveAndFlush(new ComentarioExperiencia(publicacion,
                usuarios.getReferenceById(actor.id()), datos.texto()));
        avisos.comentario(publicacion, actor, comentario.getId());
        return respuesta(comentario);
    }
    public ComentarioRespuesta editar(Long id, Long comentarioId, @Valid ComentarioEdicion datos, LoginRespuesta actor) {
        var comentario = bloquearPropio(id, comentarioId, actor);
        if (comentario.getEliminadaEn() != null || comentario.isOculto()) throw noEncontrado();
        if (comentario.getVersion() != datos.version())
            throw new ResponseStatusException(HttpStatus.CONFLICT, "El comentario cambió. Vuelve a consultarlo antes de editar");
        comentario.editar(datos.texto());
        comentarios.flush();
        return respuesta(comentario);
    }
    public void eliminar(Long id, Long comentarioId, LoginRespuesta actor) {
        var comentario = bloquearPropio(id, comentarioId, actor);
        // El autor puede eliminar su comentario moderado sin restaurarlo.
        comentario.eliminar();
        comentarios.flush();
        avisos.retirarComentario(comentario.getPublicacion());
    }
    private ComentarioExperiencia bloquearPropio(Long id, Long comentarioId, LoginRespuesta actor) {
        PropiedadPublicacionService.exigirAutenticado(actor);
        PropiedadPublicacionService.validarId(comentarioId);
        PropiedadPublicacionService.exigirVisible(publicaciones.bloquear(id));
        var comentario = comentarios.findByIdAndPublicacion_Id(comentarioId, id).orElseThrow(ComentarioExperienciaService::noEncontrado);
        if (!comentario.getAutor().getId().equals(actor.id())) throw noEncontrado();
        return comentario;
    }
    public static ComentarioRespuesta respuesta(ComentarioExperiencia comentario) {
        return new ComentarioRespuesta(comentario.getId(), comentario.getAutor().getNombre(),
                comentario.getTexto(), comentario.getCreadaEn(), comentario.getActualizadaEn(), comentario.getVersion(), comentario.getAutor().getId());
    }
    public static void validarPagina(int pagina, int tamanio) {
        if (pagina < 0 || tamanio < 1 || tamanio > 50)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La página debe ser no negativa y el tamaño debe estar entre 1 y 50");
    }
    private static ResponseStatusException noEncontrado() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Comentario no encontrado");
    }
}
