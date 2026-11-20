package com.seatour.seatour.service;

import com.seatour.seatour.dto.*;
import com.seatour.seatour.model.Notificacion;
import com.seatour.seatour.service.experiencias.AgrupacionAvisoExperienciaService;
import com.seatour.seatour.repository.NotificacionRepository;
import com.seatour.seatour.repository.UsuarioRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.time.Instant;
import java.util.List;

@Service
@Transactional(readOnly = true)
public class NotificacionService {
    private static final List<String> TIPOS_METEOROLOGICOS = List.of("METEOROLOGIA_ADVERSA", "METEOROLOGIA_SIMULACION");
    private final NotificacionRepository notificaciones;
    private final UsuarioRepository usuarios;
    private final EscenarioMeteorologicoDemo escenario;
    private final ModoDemoService demo;

    private final AgrupacionAvisoExperienciaService gruposExperiencias;

    public NotificacionService(NotificacionRepository notificaciones, UsuarioRepository usuarios,
            AgrupacionAvisoExperienciaService gruposExperiencias, EscenarioMeteorologicoDemo escenario, ModoDemoService demo) {
        this.notificaciones = notificaciones;
        this.usuarios = usuarios;
        this.gruposExperiencias = gruposExperiencias;
        this.escenario = escenario;
        this.demo = demo;
    }

    /** Uso interno desde servicios transaccionales: persiste junto al cambio de negocio.
     * La clave debe identificar el evento concreto; su unicidad se aplica por destinatario.
     * Un reintento devuelve la notificación original sin cambiar contenido ni lectura.
     * Para varios destinatarios, bloquear usuarios en orden ascendente de id.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public NotificacionRespuesta generar(Long usuarioId, String claveDeduplicacion,
            String tipo, String titulo, String mensaje) {
        validarId(usuarioId);
        String clave = validarTexto(claveDeduplicacion, 200, "clave de deduplicación");
        String tipoValidado = validarTexto(tipo, 100, "tipo");
        String tituloValidado = validarTexto(titulo, 200, "título");
        String mensajeValidado = validarTexto(mensaje, 2000, "mensaje");
        // Serializa las publicaciones de cada usuario antes de comprobar la clave.
        // La restricción única protege además la integridad en la base de datos.
        var usuario = usuarios.bloquearPorId(usuarioId)
                .orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Usuario no encontrado"));
        var existente = notificaciones.findByUsuario_IdAndClaveDeduplicacion(usuarioId, clave);
        if (existente.isPresent()) return NotificacionRespuesta.desde(existente.get());
        return NotificacionRespuesta.desde(notificaciones.saveAndFlush(
                new Notificacion(usuario, clave, tipoValidado, tituloValidado, mensajeValidado)));
    }

    @Transactional
    public NotificacionesPaginaRespuesta listar(LoginRespuesta actor, int pagina, int tamanio) {
        Long usuarioId = usuarioAutenticado(actor);
        if (pagina < 0 || tamanio < 1 || tamanio > 100)
            throw error(HttpStatus.BAD_REQUEST, "La página debe ser no negativa y el tamaño debe estar entre 1 y 100");
        gruposExperiencias.normalizarUsuario(usuarioId);
        // El OPERADOR no muestra meteorología; los avisos ficticios solo se muestran con escenario vigente.
        // Filtrar antes de paginar mantiene páginas y contador coherentes con los avisos visibles.
        var excluidos = tiposOcultos(actor);
        var resultado = !excluidos.isEmpty()
                ? notificaciones.findByUsuario_IdAndTipoNotInOrderByCreadaEnDescIdDesc(
                        usuarioId, excluidos, PageRequest.of(pagina, tamanio))
                : notificaciones.findByUsuario_IdOrderByCreadaEnDescIdDesc(usuarioId, PageRequest.of(pagina, tamanio));
        return new NotificacionesPaginaRespuesta(resultado.getContent().stream()
                .map(NotificacionRespuesta::desde).toList(), resultado.getNumber(), resultado.getSize(),
                resultado.getTotalElements(), resultado.getTotalPages());
    }

    @Transactional
    public NotificacionesContadorRespuesta contarNoLeidas(LoginRespuesta actor) {
        Long usuarioId = usuarioAutenticado(actor);
        gruposExperiencias.normalizarUsuario(usuarioId);
        var excluidos = tiposOcultos(actor);
        return new NotificacionesContadorRespuesta(!excluidos.isEmpty()
                ? notificaciones.countByUsuario_IdAndTipoNotInAndLeidaEnIsNull(usuarioId, excluidos)
                : notificaciones.countByUsuario_IdAndLeidaEnIsNull(usuarioId));
    }

    @Transactional
    public NotificacionRespuesta marcarLeida(Long id, LoginRespuesta actor) {
        validarId(id);
        Long usuarioId = usuarioAutenticado(actor);
        var anterior = notificaciones.findByIdAndUsuario_Id(id, usuarioId)
                .orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Notificacion no encontrada"));
        var publicacionId = anterior.getPublicacionExperienciaId();
        String tipo = anterior.getTipo();
        gruposExperiencias.normalizarUsuario(usuarioId);
        if (publicacionId != null && !"EXPERIENCIA_RESPUESTA".equals(tipo)) {
            id = notificaciones.findByUsuario_IdAndClaveDeduplicacion(usuarioId, tipo + ":" + publicacionId + ":GRUPO")
                    .orElseThrow(() -> error(HttpStatus.NOT_FOUND, "El grupo ya no tiene interacciones activas")).getId();
        }
        final Long idActual = id;
        // Actualizacion condicional: conserva la primera fecha de lectura ante reintentos.
        notificaciones.marcarLeida(idActual, usuarioId, Instant.now());
        return NotificacionRespuesta.desde(notificaciones.findByIdAndUsuario_Id(idActual, usuarioId)
                .orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Notificación no encontrada")));
    }

    @Transactional
    public void marcarTodasLeidas(LoginRespuesta actor) {
        Long usuarioId = usuarioAutenticado(actor);
        gruposExperiencias.normalizarUsuario(usuarioId);
        notificaciones.marcarTodasLeidas(usuarioId, Instant.now());
    }

    private List<String> tiposOcultos(LoginRespuesta actor) {
        if ("OPERADOR".equals(actor.rol())) return TIPOS_METEOROLOGICOS;
        // Tras reiniciar, las claves antiguas se retiran en la siguiente limpieza demo;
        // entretanto no deben presentar un escenario ya inactivo como vigente.
        return !demo.activo() || !escenario.aplicaFecha(java.time.LocalDate.now(EscenarioMeteorologicoDemo.ZONA))
                ? List.of(EscenarioMeteorologicoDemo.TIPO) : List.of();
    }

    private Long usuarioAutenticado(LoginRespuesta actor) {
        if (actor == null || actor.id() == null || actor.id() <= 0)
            throw error(HttpStatus.UNAUTHORIZED, "Sesión inválida");
        return actor.id();
    }
    private void validarId(Long id) {
        if (id == null || id <= 0) throw error(HttpStatus.BAD_REQUEST, "El identificador debe ser positivo");
    }
    private String validarTexto(String texto, int maximo, String campo) {
        if (texto == null || texto.isBlank() || texto.strip().length() > maximo)
            throw error(HttpStatus.BAD_REQUEST, "El campo " + campo + " es obligatorio y admite hasta " + maximo + " caracteres");
        return texto.strip();
    }
    private ResponseStatusException error(HttpStatus estado, String mensaje) {
        return new ResponseStatusException(estado, mensaje);
    }
}
