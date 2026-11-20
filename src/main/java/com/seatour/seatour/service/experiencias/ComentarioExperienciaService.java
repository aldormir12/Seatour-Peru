package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.dto.experiencias.*;
import com.seatour.seatour.model.experiencias.ComentarioExperiencia;
import com.seatour.seatour.repository.UsuarioRepository;
import com.seatour.seatour.repository.experiencias.*;
import com.seatour.seatour.service.experiencias.ia.ColaModeracionIA;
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
    private final LenguajeExperienciaValidator lenguaje;
    private final ColaModeracionIA colaIA;
    private final com.seatour.seatour.service.experiencias.ia.ConfiguracionModeracionIA configIA;
    private final com.seatour.seatour.service.NotificacionService notificaciones;
    public ComentarioExperienciaService(ComentarioExperienciaRepository comentarios,
            PublicacionExperienciaRepository consultas, PropiedadPublicacionService publicaciones,
            UsuarioRepository usuarios, AvisoExperienciaService avisos, com.seatour.seatour.service.NotificacionService notificaciones,
            LenguajeExperienciaValidator lenguaje, ColaModeracionIA colaIA,
            com.seatour.seatour.service.experiencias.ia.ConfiguracionModeracionIA configIA) {
        this.comentarios = comentarios; this.consultas = consultas; this.publicaciones = publicaciones;
        this.usuarios = usuarios; this.avisos = avisos; this.notificaciones = notificaciones;
        this.lenguaje = lenguaje;
        this.colaIA = colaIA;
        this.configIA = configIA;
    }
    @Transactional(readOnly = true)
    public ComentariosPagina listar(Long id, int pagina, int tamanio) {
        return listar(id, pagina, tamanio, null);
    }
    @Transactional(readOnly = true)
    public ComentariosPagina listar(Long id, int pagina, int tamanio, Long principalId) {
        PropiedadPublicacionService.validarId(id);
        validarPagina(pagina, tamanio);
        consultas.findByIdAndEliminadaEnIsNullAndOcultaFalse(id)
                .orElseThrow(PropiedadPublicacionService::noEncontrada);
        if (principalId != null) principalVisible(id, principalId);
        var resultado = comentarios.listarHilo(id, principalId, PageRequest.of(pagina, tamanio));
        var cantidades = new java.util.HashMap<Long, Long>();
        if (principalId == null && !resultado.isEmpty()) comentarios.contarRespuestas(
                resultado.getContent().stream().map(ComentarioExperiencia::getId).toList())
                .forEach(c -> cantidades.put(c.getPublicacionId(), c.getCantidad()));
        return new ComentariosPagina(resultado.getContent().stream().map(c -> respuesta(c, cantidades.getOrDefault(c.getId(), 0L))).toList(),
                pagina, tamanio, resultado.hasNext());
    }
    public ComentarioRespuesta crear(Long id, @Valid ComentarioSolicitud datos, LoginRespuesta actor) {
        PropiedadPublicacionService.exigirAutenticado(actor);
        var publicacion = publicaciones.bloquear(id);
        PropiedadPublicacionService.exigirVisible(publicacion);
        var principal = datos.principalId() == null ? null : principalVisible(id, datos.principalId());
        var enRespuestaA = datos.enRespuestaAId() == null ? null : intervencionVisible(id, principal, datos.enRespuestaAId());
        lenguaje.validar(datos.texto());
        var comentario = new ComentarioExperiencia(publicacion,
                usuarios.getReferenceById(actor.id()), datos.texto(), principal, enRespuestaA);
        comentario.iniciarModeracionPreventiva(configIA.isEvaluacionHabilitada());
        comentarios.saveAndFlush(comentario);
        colaIA.registrar(id, comentario.getId());
        if (comentario.isRetenidaIA()) return respuesta(comentario); // No avisar sobre contenido aún privado.
        // Reservar destinatarios en orden antes de emitir los dos avisos de una respuesta.
        var destinatarios = new java.util.TreeSet<Long>();
        Long autorPublicacion = publicacion.getReserva().getCliente().getId();
        if (!autorPublicacion.equals(actor.id())) destinatarios.add(autorPublicacion);
        if (principal != null && !principal.getAutor().getId().equals(actor.id())) destinatarios.add(principal.getAutor().getId());
        destinatarios.forEach(destinatario -> usuarios.bloquearPorId(destinatario).orElseThrow());
        avisos.comentario(publicacion, actor, comentario.getId());
        if (principal != null && !principal.getAutor().getId().equals(actor.id())) {
            notificaciones.generar(principal.getAutor().getId(), "EXPERIENCIA_RESPUESTA:" + id + ":" + comentario.getId(),
                    "EXPERIENCIA_RESPUESTA", "Respondieron a tu comentario", "Alguien respondió a tu comentario en una experiencia.");
        }
        return respuesta(comentario);
    }
    private ComentarioExperiencia principalVisible(Long id, Long principalId) {
        PropiedadPublicacionService.validarId(principalId);
        return comentarios.findByIdAndPublicacion_Id(principalId, id)
                .filter(c -> c.getPrincipal() == null && c.getEliminadaEn() == null && !c.isOculto() && !c.isRetenidaIA())
                .orElseThrow(ComentarioExperienciaService::noEncontrado);
    }
    private ComentarioExperiencia intervencionVisible(Long id, ComentarioExperiencia principal, Long destinoId) {
        PropiedadPublicacionService.validarId(destinoId);
        if (principal == null)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Indica el hilo de la intervención respondida");
        return comentarios.findByIdAndPublicacion_Id(destinoId, id)
                .filter(c -> c.getEliminadaEn() == null && !c.isOculto() && !c.isRetenidaIA())
                .filter(c -> (c.getPrincipal() == null ? c.getId() : c.getPrincipal().getId()).equals(principal.getId()))
                .orElseThrow(ComentarioExperienciaService::noEncontrado);
    }
    public ComentarioRespuesta editar(Long id, Long comentarioId, @Valid ComentarioEdicion datos, LoginRespuesta actor) {
        var comentario = bloquearPropio(id, comentarioId, actor);
        if (comentario.getEliminadaEn() != null || comentario.isOculto()) throw noEncontrado();
        if (comentario.getVersion() != datos.version())
            throw new ResponseStatusException(HttpStatus.CONFLICT, "El comentario cambió. Vuelve a consultarlo antes de editar");
        if (comentario.getPrincipal() != null) principalVisible(id, comentario.getPrincipal().getId());
        lenguaje.validar(datos.texto());
        boolean cambiaTexto = !comentario.getTexto().equals(datos.texto().strip());
        comentario.editar(datos.texto());
        if (cambiaTexto || comentario.isRetenidaIA()) comentario.reevaluarPreventivamente(configIA.isEvaluacionHabilitada());
        comentarios.flush();
        colaIA.registrar(id, comentario.getId());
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
        var publicacion = publicaciones.bloquear(id);
        PropiedadPublicacionService.exigirActiva(publicacion);
        if (publicacion.isOculta()) throw noEncontrado();
        var comentario = comentarios.findByIdAndPublicacion_Id(comentarioId, id).orElseThrow(ComentarioExperienciaService::noEncontrado);
        if (!comentario.getAutor().getId().equals(actor.id())) throw noEncontrado();
        return comentario;
    }
    public static ComentarioRespuesta respuesta(ComentarioExperiencia comentario) {
        return respuesta(comentario, 0);
    }
    private static ComentarioRespuesta respuesta(ComentarioExperiencia comentario, long totalRespuestas) {
        var destino = comentario.getEnRespuestaA();
        var principal = comentario.getPrincipal();
        boolean destinoVisible = destino != null && principal != null
                && principal.getEliminadaEn() == null && !principal.isOculto() && !principal.isRetenidaIA()
                && destino.getEliminadaEn() == null && !destino.isOculto() && !destino.isRetenidaIA()
                && destino.getPublicacion().getId().equals(comentario.getPublicacion().getId())
                && (destino.getPrincipal() == null ? destino.getId() : destino.getPrincipal().getId()).equals(principal.getId());
        return new ComentarioRespuesta(comentario.getId(), comentario.getAutor().getNombre(),
                comentario.getTexto(), comentario.getCreadaEn(), comentario.getActualizadaEn(), comentario.getVersion(), comentario.getAutor().getId(),
                principal == null ? null : principal.getId(), totalRespuestas,
                destinoVisible ? destino.getId() : null, destinoVisible ? destino.getAutor().getNombre() : null,
                comentario.getEstadoPublicacionIA());
    }
    public static void validarPagina(int pagina, int tamanio) {
        if (pagina < 0 || tamanio < 1 || tamanio > 50)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La página debe ser no negativa y el tamaño debe estar entre 1 y 50");
    }
    private static ResponseStatusException noEncontrado() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Comentario no encontrado");
    }
}
