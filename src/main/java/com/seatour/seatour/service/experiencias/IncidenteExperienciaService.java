package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.dto.experiencias.IncidentesDtos.*;
import com.seatour.seatour.dto.experiencias.ModeracionSolicitud;
import com.seatour.seatour.service.NotificacionService;
import com.seatour.seatour.model.experiencias.*;
import com.seatour.seatour.model.experiencias.IncidenteExperiencia.*;
import com.seatour.seatour.model.experiencias.EventoModeracionExperiencia.*;
import com.seatour.seatour.repository.UsuarioRepository;
import com.seatour.seatour.repository.experiencias.*;
import jakarta.validation.Valid;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.domain.Specification;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.server.ResponseStatusException;

@Service
@Validated
@Transactional
public class IncidenteExperienciaService {
    private final IncidenteExperienciaRepository incidentes;
    private final DenunciaExperienciaRepository denuncias;
    private final EventoModeracionExperienciaRepository eventos;
    private final ComentarioExperienciaRepository comentarios;
    private final UsuarioRepository usuarios;
    private final PropiedadPublicacionService bloqueos;
    private final ModeracionExperienciaService moderacion;
    private final HuellaContenidoExperienciaService huellas;
    private final EvaluacionModeracionIARepository evaluacionesIa;
    private final EvaluacionContextualGroqRepository contextuales;
    private final NotificacionService notificaciones;
    private final NotificacionResolucionDenunciaService avisosDenuncias;
    private static final String RETIRO_ADMIN = "Retiro lógico ADMIN; ";

    public IncidenteExperienciaService(IncidenteExperienciaRepository incidentes, DenunciaExperienciaRepository denuncias,
            EventoModeracionExperienciaRepository eventos, ComentarioExperienciaRepository comentarios,
            UsuarioRepository usuarios, PropiedadPublicacionService bloqueos, ModeracionExperienciaService moderacion,
            HuellaContenidoExperienciaService huellas, EvaluacionModeracionIARepository evaluacionesIa,
            EvaluacionContextualGroqRepository contextuales, NotificacionService notificaciones,
            NotificacionResolucionDenunciaService avisosDenuncias) {
        this.incidentes = incidentes; this.denuncias = denuncias; this.eventos = eventos;
        this.comentarios = comentarios; this.usuarios = usuarios; this.bloqueos = bloqueos;
        this.moderacion = moderacion; this.huellas = huellas;
        this.evaluacionesIa = evaluacionesIa; this.contextuales = contextuales;
        this.notificaciones = notificaciones;
        this.avisosDenuncias = avisosDenuncias;
    }

    public DenunciaConfirmacion denunciar(Long publicacionId, Long comentarioId, @Valid DenunciaSolicitud datos, LoginRespuesta actor) {
        PropiedadPublicacionService.exigirAutenticado(actor);
        // Todos los escritores del contenido usan reserva -> publicación. No se bloquea primero el incidente.
        var publicacion = bloqueos.bloquear(publicacionId);
        var comentario = comentarioId == null ? null : comentario(publicacionId, comentarioId);
        Long autorId = comentario == null ? publicacion.getReserva().getCliente().getId() : comentario.getAutor().getId();
        if (autorId.equals(actor.id()))
            throw error(HttpStatus.FORBIDDEN, "No puedes denunciar tu propio contenido.");
        var existente = comentario == null ? incidentes.findByPublicacion_IdAndComentarioIsNull(publicacionId)
                : incidentes.findByComentario_Id(comentarioId);
        var incidente = existente.orElse(null);
        String huella = huellas.calcular(publicacion, comentario);
        // Esta confirmación no revela contenido, motivo, administrador, denunciantes ni identificadores internos.
        if (incidente != null && incidente.getEstado() == Estado.CERRADO
                && huella.equals(incidente.getHuellaRevisada())) {
            boolean medidas = incidente.isMedidasTomadas();
            return new DenunciaConfirmacion("YA_REVISADO", medidas
                    ? "Este contenido ya fue revisado y se tomaron medidas."
                    : "Este contenido ya fue revisado y no se tomaron medidas.", false, true, medidas);
        }
        // Un reintento del mismo denunciante conserva su confirmación aunque ADMIN haya
        // ocultado temporalmente el objetivo después del primer envío. No crea registros
        // ni revela contenido a otro usuario. Un cierre modificado abrirá un ciclo nuevo.
        if (incidente != null && incidente.getEstado() != Estado.CERRADO
                && denuncias.existsByIncidente_IdAndCicloAndDenunciante_Id(incidente.getId(), incidente.getCiclo(), actor.id()))
            return new DenunciaConfirmacion("YA_DENUNCIADO", "Ya registramos tu denuncia para esta revisión.", false, false, false);
        exigirVisible(publicacion, comentario);
        if (incidente == null) {
            incidente = incidentes.saveAndFlush(new IncidenteExperiencia(publicacion, comentario));
            evento(incidente, actor, Origen.USUARIO, Accion.ABIERTO, null, null);
        } else if (incidente.getEstado() == Estado.CERRADO) {
            incidente.reabrir();
            incidentes.flush();
            evento(incidente, actor, Origen.USUARIO, Accion.REABIERTO, Estado.CERRADO,
                    "El contenido cambió respecto a la última resolución.");
        }
        incidente.registrarDenuncia();
        denuncias.saveAndFlush(new DenunciaExperiencia(incidente, usuarios.getReferenceById(actor.id()),
                datos.motivo(), datos.detalle(), texto(publicacion, comentario), huella, version(publicacion, comentario)));
        evento(incidente, actor, Origen.USUARIO, Accion.DENUNCIA_REGISTRADA, incidente.getEstado(), null);
        return new DenunciaConfirmacion("DENUNCIA_REGISTRADA", "Recibimos tu denuncia. Será revisada por el equipo.",
                true, false, false);
    }

    @Transactional(readOnly = true)
    public Pagina<IncidenteResumen> listar(Estado estado, int pagina, int tamanio, LoginRespuesta actor) {
        return listar(estado, null, null, null, null, pagina, tamanio, actor);
    }

    @Transactional(readOnly = true)
    public IndicadoresIncidentes indicadores(LoginRespuesta actor) {
        exigirAdmin(actor);
        var datos = incidentes.indicadoresGlobales();
        var decisiones = new ArrayList<ConteoDecisionIa>();
        evaluacionesIa.resumirDecisionesAdmin().forEach(fila -> decisiones.add(conteoDecision("OpenAI", fila)));
        contextuales.resumirDecisionesAdmin().forEach(fila -> decisiones.add(conteoDecision("Groq", fila)));
        var motivos = new ArrayList<ConteoMotivoIa>();
        evaluacionesIa.resumirCategoriasAdmin().forEach(fila -> motivos.add(
                new ConteoMotivoIa("OpenAI", fila[0].toString(), ((Number) fila[1]).longValue())));
        contextuales.resumirCategoriasAdmin(EvaluacionContextualGroq.Estado.COMPLETADA).forEach(fila -> motivos.add(
                new ConteoMotivoIa("Groq", fila[0].toString(), ((Number) fila[1]).longValue())));
        var acciones = eventos.resumirAccionesAdmin().stream().map(fila -> new ConteoAccionModeracion(
                fila[0].toString(), fila[1].toString(), ((Number) fila[2]).longValue())).toList();
        var resoluciones = incidentes.resumirResolucionesAdmin(Estado.CERRADO).stream().map(fila ->
                new ConteoResolucionModeracion((Resolucion) fila[0], ((Number) fila[1]).longValue())).toList();
        return new IndicadoresIncidentes(datos.getAbiertos(), datos.getEnRevision(), datos.getCerrados(),
                datos.getPendientesAtencion(), new ReporteModeracion(java.time.Instant.now(), decisiones, motivos, acciones, resoluciones));
    }

    private static ConteoDecisionIa conteoDecision(String proveedor, Object[] fila) {
        return new ConteoDecisionIa(proveedor, fila[0].toString(), fila[1] == null ? null : fila[1].toString(),
                ((Number) fila[2]).longValue());
    }

    @Transactional(readOnly = true)
    public Pagina<IncidenteResumen> listar(Estado estado, TipoContenidoFiltro tipo, Origen origen,
            LocalDate desde, LocalDate hasta, int pagina, int tamanio, LoginRespuesta actor) {
        return listar(estado, false, tipo, origen, desde, hasta, pagina, tamanio, actor);
    }

    @Transactional(readOnly = true)
    public Pagina<IncidenteResumen> listar(Estado estado, boolean pendientes, TipoContenidoFiltro tipo, Origen origen,
            LocalDate desde, LocalDate hasta, int pagina, int tamanio, LoginRespuesta actor) {
        exigirAdmin(actor); validarPagina(pagina, tamanio);
        if (pendientes && estado != null)
            throw error(HttpStatus.BAD_REQUEST, "No combines pendientes con un estado individual.");
        if ((desde != null && (desde.getYear() < 1 || desde.getYear() > 9999))
                || (hasta != null && (hasta.getYear() < 1 || hasta.getYear() > 9999)))
            throw error(HttpStatus.BAD_REQUEST, "Indica fechas entre los años 0001 y 9999.");
        if (desde != null && hasta != null && desde.isAfter(hasta))
            throw error(HttpStatus.BAD_REQUEST, "La fecha inicial no puede ser posterior a la final.");
        var zona = ZoneId.of("America/Lima");
        var inicio = desde == null ? null : desde.atStartOfDay(zona).toInstant();
        var fin = hasta == null ? null : hasta.plusDays(1).atStartOfDay(zona).toInstant();
        Specification<IncidenteExperiencia> filtro = (raiz, consulta, cb) -> {
            var condiciones = new ArrayList<Predicate>();
            if (estado != null) condiciones.add(cb.equal(raiz.get("estado"), estado));
            if (pendientes) condiciones.add(raiz.get("estado").in(Estado.ABIERTO, Estado.EN_REVISION));
            if (tipo == TipoContenidoFiltro.PUBLICACION) condiciones.add(cb.isNull(raiz.get("comentario")));
            else if (tipo != null) {
                var comentario = raiz.join("comentario", JoinType.LEFT);
                condiciones.add(cb.isNotNull(comentario.get("id")));
                condiciones.add(tipo == TipoContenidoFiltro.COMENTARIO ? cb.isNull(comentario.get("principal"))
                        : cb.isNotNull(comentario.get("principal")));
            }
            if (origen != null) {
                // EXISTS no multiplica filas; varios orígenes pueden participar en un mismo ciclo.
                var actividad = consulta.subquery(Long.class);
                var evento = actividad.from(EventoModeracionExperiencia.class);
                actividad.select(cb.literal(1L)).where(cb.equal(evento.get("incidente"), raiz),
                        cb.equal(evento.get("ciclo"), raiz.get("ciclo")), cb.equal(evento.get("origen"), origen));
                condiciones.add(cb.exists(actividad));
            }
            if (inicio != null) condiciones.add(cb.greaterThanOrEqualTo(raiz.get("actualizadaEn"), inicio));
            if (fin != null) condiciones.add(cb.lessThan(raiz.get("actualizadaEn"), fin));
            return cb.and(condiciones.toArray(Predicate[]::new));
        };
        var orden = Sort.by(Sort.Order.desc("actualizadaEn"), Sort.Order.desc("id"));
        var encontrados = incidentes.findAll(filtro, PageRequest.of(pagina, tamanio, orden));
        Map<Long, DenunciaExperienciaRepository.ConteoIncidente> conteos = encontrados.isEmpty() ? Map.of() :
                denuncias.contarPorIncidentes(encontrados.getContent().stream().map(IncidenteExperiencia::getId).toList())
                        .stream().collect(Collectors.toMap(DenunciaExperienciaRepository.ConteoIncidente::getIncidenteId, Function.identity()));
        return pagina(encontrados.map(i -> {
            var conteo = conteos.get(i.getId());
            return resumen(i, conteo == null ? 0 : conteo.getActuales(), conteo == null ? 0 : conteo.getTotal());
        }));
    }

    @Transactional(readOnly = true)
    public IncidenteDetalle detalle(Long id, LoginRespuesta actor) {
        exigirAdmin(actor);
        return detalle(buscar(id));
    }

    @Transactional(readOnly = true)
    public Pagina<DenunciaDetalle> denuncias(Long id, int pagina, int tamanio, LoginRespuesta actor) {
        exigirAdmin(actor); validarPagina(pagina, tamanio); buscar(id);
        return pagina(denuncias.findByIncidente_IdOrderByCreadaEnAscIdAsc(id, PageRequest.of(pagina, tamanio))
                .map(d -> new DenunciaDetalle(d.getId(), d.getDenunciante().getId(), d.getCiclo(), d.getMotivo(),
                        d.getDetalle(), d.getEvidencia(), d.getHuellaContenido(), d.getVersionContenido(), d.getCreadaEn())));
    }

    @Transactional(readOnly = true)
    public Pagina<EventoDetalle> eventos(Long id, int pagina, int tamanio, LoginRespuesta actor) {
        exigirAdmin(actor); validarPagina(pagina, tamanio);
        var incidente = buscar(id);
        // Incluye acciones administrativas sobre el objetivo anteriores a su primera denuncia.
        var registros = incidente.getComentario() == null
                ? eventos.findByPublicacion_IdAndComentarioIsNullOrderByCreadaEnAscIdAsc(incidente.getPublicacion().getId(), PageRequest.of(pagina, tamanio))
                : eventos.findByComentario_IdOrderByCreadaEnAscIdAsc(incidente.getComentario().getId(), PageRequest.of(pagina, tamanio));
        return pagina(registros.map(e -> new EventoDetalle(e.getId(), e.getActor() == null ? null : e.getActor().getId(),
                e.getEvaluacionIa() == null ? null : e.getEvaluacionIa().getId(),
                e.getCiclo(), e.getOrigen(), e.getAccion(), e.getEstadoAnterior(), e.getEstadoNuevo(), e.getResolucion(), e.getMedidasTomadas(),
                e.getOcultoAnterior(), e.getOcultoNuevo(), e.getDetalle(), e.getEvidencia(), e.getHuellaContenido(),
                e.getVersionContenido(), e.getCreadaEn())));
    }

    public IncidenteDetalle ocultarTemporalmente(Long id, @Valid OcultacionTemporalSolicitud datos, LoginRespuesta actor) {
        exigirAdmin(actor); PropiedadPublicacionService.validarId(id);
        Long publicacionId = incidentes.buscarPublicacionId(id).orElseThrow(IncidenteExperienciaService::noEncontrado);
        bloqueos.bloquear(publicacionId);
        var incidente = buscar(id);
        var p = incidente.getPublicacion(); var c = incidente.getComentario();
        if (incidente.getVersion() != datos.version() || version(p, c) != datos.versionContenido())
            throw error(HttpStatus.CONFLICT, "El incidente o el contenido cambió. Actualiza antes de continuar.");
        if (incidente.getEstado() == Estado.CERRADO
                || denuncias.countByIncidente_IdAndCiclo(id, incidente.getCiclo()) == 0 || !visible(p, c))
            throw error(HttpStatus.CONFLICT,
                    "Solo puede ocultarse temporalmente contenido público con una denuncia de usuario en el ciclo abierto actual.");
        var solicitud = new ModeracionSolicitud(true, datos.versionContenido(), "Ocultación temporal por denuncia de usuario");
        if (c == null) moderacion.publicacion(publicacionId, solicitud, actor);
        else moderacion.comentario(publicacionId, c.getId(), solicitud, actor);
        Estado anterior = incidente.getEstado();
        incidente.revisar();
        evento(incidente, actor, Origen.ADMIN, Accion.EN_REVISION, anterior,
                "Ocultación temporal por denuncia de usuario; pendiente de resolución definitiva. "
                        + "No confirma infracción, no elimina contenido ni libera la reserva.");
        incidentes.flush();
        return detalle(incidente);
    }

    public IncidenteDetalle gestionar(Long id, @Valid GestionSolicitud datos, LoginRespuesta actor) {
        exigirAdmin(actor); PropiedadPublicacionService.validarId(id);
        Long publicacionId = incidentes.buscarPublicacionId(id).orElseThrow(IncidenteExperienciaService::noEncontrado);
        // La proyección anterior no carga una instancia que pudiera quedar obsoleta antes de adquirir el bloqueo.
        bloqueos.bloquear(publicacionId);
        var incidente = buscar(id);
        var publicacion = incidente.getPublicacion();
        var comentario = incidente.getComentario();
        if (incidente.getVersion() != datos.version() || version(publicacion, comentario) != datos.versionContenido())
            throw error(HttpStatus.CONFLICT, "El incidente o el contenido cambió. Actualiza antes de continuar.");
        if (datos.resolucion() != Resolucion.INFRACCION_CONFIRMADA && datos.resolucion() != Resolucion.SIN_INFRACCION)
            throw error(HttpStatus.BAD_REQUEST, "Selecciona confirmar o descartar la infracción.");
        boolean confirmar = datos.resolucion() == Resolucion.INFRACCION_CONFIRMADA;
        if (confirmar && (datos.motivo() == null || datos.motivo() == DenunciaExperiencia.Motivo.OTRO))
            throw error(HttpStatus.BAD_REQUEST, "Selecciona un motivo predefinido de retiro.");
        if (!confirmar && datos.motivo() != null)
            throw error(HttpStatus.BAD_REQUEST, "Descartar no admite un motivo de sanción.");
        boolean cerrado = incidente.getEstado() == Estado.CERRADO;
        if (cerrado != datos.correccionExcepcional())
            throw error(HttpStatus.CONFLICT, cerrado ? "La resolución cerrada requiere corrección excepcional explícita."
                    : "El incidente no está cerrado; utiliza la resolución normal.");
        boolean eliminadoObjetivo = comentario == null ? publicacion.getEliminadaEn() != null : comentario.getEliminadaEn() != null;
        // La evidencia del último cierre acredita quién retiró exactamente esta versión.
        // Nunca convertir un borrado del autor o un histórico sin esa evidencia en una restauración.
        boolean retiroAdminAcreditado = cerrado && eliminadoObjetivo && eventos
                .findFirstByIncidente_IdAndCicloAndAccionOrderByCreadaEnDescIdDesc(incidente.getId(), incidente.getCiclo(), Accion.CERRADO)
                .filter(e -> e.getOrigen() == Origen.ADMIN && e.getActor() != null
                        && e.getResolucion() == Resolucion.INFRACCION_CONFIRMADA
                        && e.getDetalle() != null && e.getDetalle().startsWith(RETIRO_ADMIN)
                        && e.getVersionContenido() == version(publicacion, comentario)
                        && e.getHuellaContenido().equals(huellas.calcular(publicacion, comentario))).isPresent();
        Estado anterior = incidente.getEstado();
        if (cerrado) {
            incidente.reabrir();
            evento(incidente, actor, Origen.ADMIN, Accion.REABIERTO, anterior,
                    "Corrección excepcional ADMIN de resolución anterior; no altera por sí sola el contenido.");
            anterior = incidente.getEstado();
        }
        boolean ocultoAnterior = oculto(publicacion, comentario);
        boolean retiroNuevo = false;
        String motivo = confirmar ? motivoRetiro(datos.motivo()) : "Infracción descartada por ADMIN";
        if (confirmar) retiroNuevo = moderacion.retirarPorAdmin(publicacion, comentario, actor);
        else moderacion.descartarPorAdmin(publicacion, comentario, actor, retiroAdminAcreditado);
        incidente.cerrar(datos.resolucion(), huellas.calcular(publicacion, comentario),
                version(publicacion, comentario), confirmar);
        String detalleResolucion = confirmar
                ? (retiroNuevo || retiroAdminAcreditado ? RETIRO_ADMIN : "Confirmación sobre contenido previamente eliminado; ")
                    + "motivo: " + motivo + "; evidencia e historial conservados."
                    + (comentario == null ? " La eliminación lógica libera la reserva." : " Retiro del comentario, sin afectar la reserva.")
                : "Infracción descartada; sin sanción. " + (retiroAdminAcreditado
                    ? "Retiro ADMIN corregido; visibilidad sujeta a las demás condiciones."
                    : "No revierte eliminaciones ajenas a esta decisión; visibilidad sujeta al contexto.");
        var cierre = eventos.saveAndFlush(new EventoModeracionExperiencia(publicacion, comentario, incidente,
                usuarios.getReferenceById(actor.id()), Origen.ADMIN, Accion.CERRADO, anterior, detalleResolucion,
                texto(publicacion, comentario), huellas.calcular(publicacion, comentario), version(publicacion, comentario),
                ocultoAnterior, oculto(publicacion, comentario)));
        Long autorId = comentario == null ? publicacion.getReserva().getCliente().getId() : comentario.getAutor().getId();
        avisosDenuncias.notificarCierre(incidente, retiroNuevo ? autorId : null);
        if (retiroNuevo) {
            notificaciones.generar(autorId, "MODERACION_RETIRADO:" + cierre.getId(), "MODERACION_OCULTADO",
                    "El equipo de SeaTour ha retirado tu contenido",
                    TextoNotificacionModeracion.mensajeRetiro(publicacion, comentario, motivo));
        }
        incidentes.flush();
        return detalle(incidente);
    }

    private static String motivoRetiro(DenunciaExperiencia.Motivo motivo) {
        return switch (motivo) {
            case SPAM -> "Spam";
            case ACOSO -> "Acoso";
            case ODIO -> "Lenguaje de odio";
            case VIOLENCIA -> "Violencia";
            case CONTENIDO_SEXUAL -> "Contenido sexual";
            case FRAUDE -> "Fraude";
            case OTRO -> throw error(HttpStatus.BAD_REQUEST, "Selecciona un motivo predefinido.");
        };
    }

    /** Sin denunciante ficticio ni notificaciones; comparte agrupación y ciclos con las denuncias. */
    public void registrarEvaluacionIA(EvaluacionModeracionIA evaluacion) {
        registrarRevisionIA(evaluacion, "Evaluación automática: requiere revisión humana; no altera visibilidad.");
    }
    public void registrarResultadoContextualIA(EvaluacionModeracionIA evaluacion, Long contextualId,
            EvaluacionModeracionIA.Decision decisionFinal, boolean bloqueoAplicado) {
        // La ocultación efectiva ya cierra y audita el incidente dentro de su transacción.
        // No añadir EN_REVISION ni sustituir la resolución por IA después del cierre.
        if (bloqueoAplicado) return;
        // Aprobación registrada en la evaluación hija; no forzar revisión ni cerrar denuncias/ADMIN.
        if (decisionFinal == EvaluacionModeracionIA.Decision.APROBADO) return;
        registrarRevisionIA(evaluacion, "Análisis contextual Groq #" + contextualId
                + "; evaluación inicial #" + evaluacion.getId()
                + "; decisión final " + decisionFinal.name()
                + (decisionFinal == EvaluacionModeracionIA.Decision.BLOQUEADO
                        ? "; infracción señalada pendiente de acción ADMIN; sin sanción automática."
                        : "; requiere revisión humana; no altera visibilidad."), false);
    }
    private void registrarRevisionIA(EvaluacionModeracionIA evaluacion, String nota) {
        registrarRevisionIA(evaluacion, nota, true);
    }
    private void registrarRevisionIA(EvaluacionModeracionIA evaluacion, String nota, boolean revisionInicial) {
        var p = bloqueos.bloquear(evaluacion.getPublicacion().getId());
        var c = evaluacion.getComentario();
        String huella = huellas.calcular(p, c);
        var incidente = (c == null ? incidentes.findByPublicacion_IdAndComentarioIsNull(p.getId())
                : incidentes.findByComentario_Id(c.getId())).orElse(null);
        if (incidente != null && incidente.getEstado() == Estado.CERRADO && huella.equals(incidente.getHuellaRevisada())) {
            boolean cierreIa = eventos.existsByIncidente_IdAndCicloAndAccionAndOrigen(
                    incidente.getId(), incidente.getCiclo(), Accion.CERRADO, Origen.IA);
            evaluacion.omitirAccion(cierreIa ? "RESOLUCION_IA_VIGENTE" : "RESOLUCION_ADMIN_VIGENTE");
            return;
        }
        Estado anterior = incidente == null ? null : incidente.getEstado();
        if (incidente == null) incidente = incidentes.saveAndFlush(new IncidenteExperiencia(p, c));
        else if (incidente.getEstado() == Estado.CERRADO) incidente.reabrir();
        incidente.revisar();
        eventos.save(new EventoModeracionExperiencia(p, c, incidente, null, Origen.IA, Accion.EN_REVISION,
                anterior, nota,
                // El índice reserva evaluacion_ia_id para UNA revisión inicial OpenAI.
                // Groq conserva su evidencia en la evaluación hija y ambos IDs en la nota;
                // no reutilizar esa clave única para una segunda revisión contextual.
                texto(p, c), huella, version(p, c), null, null, revisionInicial ? evaluacion : null));
        incidentes.flush();
    }

    private void evento(IncidenteExperiencia incidente, LoginRespuesta actor, Origen origen, Accion accion,
            Estado anterior, String nota) {
        var p = incidente.getPublicacion(); var c = incidente.getComentario();
        eventos.save(new EventoModeracionExperiencia(p, c, incidente, usuarios.getReferenceById(actor.id()),
                origen, accion, anterior, nota, texto(p, c), huellas.calcular(p, c), version(p, c), null, null));
    }
    private IncidenteExperiencia buscar(Long id) {
        PropiedadPublicacionService.validarId(id);
        return incidentes.findById(id).orElseThrow(IncidenteExperienciaService::noEncontrado);
    }
    private ComentarioExperiencia comentario(Long publicacionId, Long id) {
        PropiedadPublicacionService.validarId(id);
        return comentarios.findByIdAndPublicacion_Id(id, publicacionId).orElseThrow(IncidenteExperienciaService::noEncontrado);
    }
    private static void exigirVisible(PublicacionExperiencia p, ComentarioExperiencia c) {
        PropiedadPublicacionService.exigirVisible(p);
        if (c != null && (c.getEliminadaEn() != null || c.isOculto() || c.isRetenidaIA()
                || (c.getPrincipal() != null && (c.getPrincipal().getEliminadaEn() != null || c.getPrincipal().isOculto() || c.getPrincipal().isRetenidaIA()))))
            throw noEncontrado();
    }
    private static boolean visible(PublicacionExperiencia p, ComentarioExperiencia c) {
        return !eliminado(p, c) && !p.isOculta() && !p.isRetenidaIA() && (c == null || (!c.isOculto() && !c.isRetenidaIA()
                && (c.getPrincipal() == null || (c.getPrincipal().getEliminadaEn() == null && !c.getPrincipal().isOculto() && !c.getPrincipal().isRetenidaIA()))));
    }
    private static boolean eliminado(PublicacionExperiencia p, ComentarioExperiencia c) {
        return p.getEliminadaEn() != null || (c != null && c.getEliminadaEn() != null);
    }
    private static boolean oculto(PublicacionExperiencia p, ComentarioExperiencia c) { return c == null ? p.isOculta() : c.isOculto(); }
    private static String texto(PublicacionExperiencia p, ComentarioExperiencia c) { return c == null ? p.getDescripcion() : c.getTexto(); }
    private static long version(PublicacionExperiencia p, ComentarioExperiencia c) { return c == null ? p.getVersion() : c.getVersion(); }
    private IncidenteResumen resumen(IncidenteExperiencia i) {
        return resumen(i, denuncias.countByIncidente_IdAndCiclo(i.getId(), i.getCiclo()), denuncias.countByIncidente_Id(i.getId()));
    }
    private IncidenteResumen resumen(IncidenteExperiencia i, long denunciasCiclo, long denunciasTotal) {
        var p = i.getPublicacion(); var c = i.getComentario();
        return new IncidenteResumen(i.getId(), p.getId(), c == null ? null : c.getId(),
                c == null ? "PUBLICACION" : c.getPrincipal() == null ? "COMENTARIO" : "RESPUESTA", i.getEstado(), i.getCiclo(),
                i.getVersion(), version(p, c), i.getResolucion(), i.getVersionRevisada(), i.isMedidasTomadas(),
                oculto(p, c), visible(p, c), eliminado(p, c),
                denunciasCiclo, denunciasTotal,
                i.getCreadaEn(), i.getActualizadaEn(), i.getCerradaEn(),
                c == null ? referencia(p) : referencia(c), referencia(p),
                c == null || c.getPrincipal() == null ? null : referencia(c.getPrincipal()),
                ocultadoAutomaticamenteIa(p, c), cierreAutomaticoIa(i));
    }
    private boolean cierreAutomaticoIa(IncidenteExperiencia i) {
        return i.getEstado() == Estado.CERRADO && eventos
                .findFirstByIncidente_IdAndCicloAndAccionOrderByCreadaEnDescIdDesc(i.getId(), i.getCiclo(), Accion.CERRADO)
                .filter(e -> e.getOrigen() == Origen.IA).isPresent();
    }
    private boolean ocultadoAutomaticamenteIa(PublicacionExperiencia p, ComentarioExperiencia c) {
        if (!oculto(p, c) || eliminado(p, c)) return false;
        var acciones = java.util.List.of(Accion.OCULTADO, Accion.RESTAURADO);
        var ultima = c == null
                ? eventos.findFirstByPublicacion_IdAndComentarioIsNullAndAccionInOrderByCreadaEnDescIdDesc(p.getId(), acciones)
                : eventos.findFirstByComentario_IdAndAccionInOrderByCreadaEnDescIdDesc(c.getId(), acciones);
        // Los eventos posteriores de revisión no sustituyen a la última acción de visibilidad.
        return ultima.filter(e -> e.getAccion() == Accion.OCULTADO && e.getOrigen() == Origen.IA
                && Boolean.TRUE.equals(e.getOcultoNuevo())).isPresent();
    }
    private static ReferenciaContenido referencia(PublicacionExperiencia p) {
        return new ReferenciaContenido(p.getId(), p.getReserva().getCliente().getNombre(),
                extracto(p.getDescripcion()), p.getEliminadaEn() != null, p.isOculta(), p.getEstadoPublicacionIA());
    }
    private static ReferenciaContenido referencia(ComentarioExperiencia c) {
        return new ReferenciaContenido(c.getId(), c.getAutor().getNombre(),
                extracto(c.getTexto()), c.getEliminadaEn() != null, c.isOculto(), c.getEstadoPublicacionIA());
    }
    private static String extracto(String texto) {
        if (texto == null || texto.isBlank()) return null;
        var normalizado = texto.replaceAll("\\s+", " ").strip();
        return normalizado.codePointCount(0, normalizado.length()) <= 180 ? normalizado
                : normalizado.substring(0, normalizado.offsetByCodePoints(0, 180)) + "…";
    }
    private IncidenteDetalle detalle(IncidenteExperiencia i) {
        var p = i.getPublicacion(); var c = i.getComentario();
        var autor = c == null ? p.getReserva().getCliente() : c.getAutor();
        return new IncidenteDetalle(resumen(i), texto(p, c), huellas.calcular(p, c), autor.getId(), autor.getNombre());
    }
    private static void exigirAdmin(LoginRespuesta actor) {
        PropiedadPublicacionService.exigirAutenticado(actor);
        if (!"ADMIN".equals(actor.rol())) throw error(HttpStatus.FORBIDDEN, "Solo ADMIN puede gestionar incidentes.");
    }
    static void validarPagina(int pagina, int tamanio) {
        ComentarioExperienciaService.validarPagina(pagina, tamanio);
        if ((long) pagina * tamanio > Integer.MAX_VALUE)
            throw error(HttpStatus.BAD_REQUEST, "La página solicitada excede el límite de paginación.");
    }
    private static <T> Pagina<T> pagina(Page<T> pagina) {
        return new Pagina<>(pagina.getContent(), pagina.getNumber(), pagina.getSize(), pagina.hasNext(), pagina.getTotalElements());
    }
    private static ResponseStatusException noEncontrado() { return error(HttpStatus.NOT_FOUND, "Contenido o incidente no disponible."); }
    private static ResponseStatusException error(HttpStatus estado, String mensaje) { return new ResponseStatusException(estado, mensaje); }
}
