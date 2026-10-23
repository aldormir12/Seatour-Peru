package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.model.experiencias.*;
import com.seatour.seatour.model.experiencias.EvaluacionModeracionIA.*;
import com.seatour.seatour.repository.experiencias.*;
import com.seatour.seatour.service.experiencias.ia.*;
import com.seatour.seatour.service.contextual.RegistroContextualGroq;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.Instant;
import java.util.*;

/**
 * Uso interno desde la cola durable. Nunca invoca HTTP dentro de transacciones.
 * Orden de bloqueo: reserva -> publicación -> evaluación. Nunca se llama al proveedor aquí.
 */
@Service
@Transactional
public class EvaluacionModeracionIAService {
    public record Trabajo(Long id, UUID token, Tipo tipo, String modelo, String texto,
            String archivoImagen, String huellaEntrada) {}
    private final EvaluacionModeracionIARepository evaluaciones;
    private final ComentarioExperienciaRepository comentarios;
    private final FotografiaExperienciaRepository fotos;
    private final PropiedadPublicacionService bloqueos;
    private final HuellaContenidoExperienciaService huellas;
    private final EntradaModeracionIAService entradas;
    private final ConfiguracionModeracionIA config;
    private final PoliticaModeracionIA politica;
    private final ModeracionExperienciaService moderacion;
    private final IncidenteExperienciaRepository incidentes;
    private final IncidenteExperienciaService gestionIncidentes;
    private final ColaModeracionIA cola;
    private final EventoModeracionExperienciaRepository eventos;
    private final RegistroContextualGroq contextual;
    private final PublicacionCondicionadaService retencion;
    private final PoliticaModeracionConjuntaIA politicaConjunta;

    public EvaluacionModeracionIAService(EvaluacionModeracionIARepository evaluaciones,
            ComentarioExperienciaRepository comentarios, FotografiaExperienciaRepository fotos,
            PropiedadPublicacionService bloqueos, HuellaContenidoExperienciaService huellas,
            EntradaModeracionIAService entradas, ConfiguracionModeracionIA config,
            PoliticaModeracionIA politica, ModeracionExperienciaService moderacion, IncidenteExperienciaRepository incidentes,
            IncidenteExperienciaService gestionIncidentes, ColaModeracionIA cola, EventoModeracionExperienciaRepository eventos,
            RegistroContextualGroq contextual, PublicacionCondicionadaService retencion,
            PoliticaModeracionConjuntaIA politicaConjunta) {
        this.evaluaciones = evaluaciones; this.comentarios = comentarios; this.fotos = fotos;
        this.bloqueos = bloqueos; this.huellas = huellas; this.entradas = entradas; this.config = config;
        this.politica = politica; this.moderacion = moderacion;
        this.incidentes = incidentes;
        this.gestionIncidentes = gestionIncidentes;
        this.cola = cola;
        this.eventos = eventos;
        this.contextual = contextual;
        this.retencion = retencion;
        this.politicaConjunta = politicaConjunta;
    }

    /** La instantánea se toma después del commit de la escritura y bajo su mismo bloqueo raíz. */
    public void preparar(Long publicacionId, Long comentarioId) {
        var p = bloqueos.bloquear(publicacionId);
        var c = comentarioId == null ? null : comentarios.findByIdAndPublicacion_Id(comentarioId, publicacionId).orElse(null);
        if ((comentarioId != null && c == null) || !visible(p, c)) return;
        if (c != null) { solicitarTextoComentario(publicacionId, comentarioId); return; }
        solicitarTextoPublicacion(publicacionId);
        for (var foto : fotos.findByPublicacion_IdOrderByPosicionAsc(publicacionId)) solicitarImagen(publicacionId, foto.getId());
    }

    public Long solicitarTextoPublicacion(Long publicacionId) {
        return solicitar(publicacionId, null, null, Tipo.TEXTO_PUBLICACION);
    }
    public Long solicitarTextoComentario(Long publicacionId, Long comentarioId) {
        PropiedadPublicacionService.validarId(comentarioId);
        return solicitar(publicacionId, comentarioId, null, Tipo.TEXTO_COMENTARIO);
    }
    public Long solicitarImagen(Long publicacionId, Long fotografiaId) {
        PropiedadPublicacionService.validarId(fotografiaId);
        return solicitar(publicacionId, null, fotografiaId, Tipo.IMAGEN);
    }
    private Long solicitar(Long pId, Long cId, Long fId, Tipo tipo) {
        var p = bloqueos.bloquear(pId);
        var c = cId == null ? null : comentarios.findByIdAndPublicacion_Id(cId, pId)
                .orElseThrow(PropiedadPublicacionService::noEncontrada);
        exigirVisible(p, c);
        String archivo = fId == null ? null : fotos.findByIdAndPublicacion_Id(fId, pId)
                .orElseThrow(PropiedadPublicacionService::noEncontrada).getArchivo();
        String texto = tipo == Tipo.IMAGEN ? null : c == null ? p.getDescripcion() : c.getTexto();
        String entrada = tipo == Tipo.IMAGEN ? entradas.huellaImagen(archivo) : entradas.huellaTexto(texto);
        String contexto = contexto(p, c);
        String politicaActual = politica.identificador();
        validarIdentificador(config.getModelo()); validarIdentificador(politicaActual);
        return evaluaciones.buscarDuplicada(EvaluacionModeracionIA.clave(tipo, pId, cId, fId),
                c == null ? p.getVersion() : c.getVersion(), p.getVersion(), entrada, contexto,
                config.getModelo(), politicaActual)
                .orElseGet(() -> evaluaciones.saveAndFlush(new EvaluacionModeracionIA(p, c, tipo, fId,
                        archivo, texto, entrada, contexto, config.getModelo(), politicaActual))).getId();
    }

    public void noDisponible(Long id) { bloquear(id).noDisponible(); }

    public Trabajo tomar(Long id) {
        if (!config.isEvaluacionHabilitada()) return null;
        var evaluacion = bloquear(id);
        if (!evaluacion.puedeTomarse(Instant.now())) return null;
        if (evaluacion.getIntentos() >= config.getMaxIntentos()) {
            evaluacion.suspender("INTENTOS_AGOTADOS");
            try {
                if (vigente(evaluacion) && !decisionHumanaVigente(evaluacion)) {
                    retencion.actualizar(evaluacion);
                    if (retenida(evaluacion)) gestionIncidentes.registrarEvaluacionIA(evaluacion);
                }
            } catch (EntradaModeracionIAService.EntradaNoDisponible error) {
                evaluacion.omitirAccion("ENTRADA_NO_DISPONIBLE_REVISION_ADMIN");
            }
            return null;
        }
        UUID token = evaluacion.tomar(Instant.now());
        try {
            if (!vigente(evaluacion)) { evaluacion.obsoleta(); renovar(evaluacion); return null; }
        } catch (EntradaModeracionIAService.EntradaNoDisponible error) {
            evaluacion.fallar(token, "ENTRADA_NO_DISPONIBLE", true, config.getMaxIntentos(), 60);
            return null;
        }
        evaluaciones.flush();
        return new Trabajo(id, token, evaluacion.getTipo(), evaluacion.getModelo(), evaluacion.getTexto(),
                evaluacion.getArchivoImagen(), evaluacion.getHuellaEntrada());
    }

    public void completar(Long id, UUID token, ProveedorModeracionIA.Resultado resultado) {
        var evaluacion = bloquear(id);
        if (!evaluacion.corresponde(token)) return; // Respuesta tardía de un intento reemplazado.
        PoliticaModeracionIA.validar(resultado);
        boolean mismaConfiguracion = config.getModelo().equals(evaluacion.getModelo())
                && politica.identificador().equals(evaluacion.getPolitica());
        Decision decision = mismaConfiguracion ? politica.decidir(resultado, evaluacion.getTipo()) : Decision.REVISION;
        var categorias = new LinkedHashMap<String, CategoriaModeracionIA>();
        resultado.categorias().forEach((nombre, c) -> categorias.put(nombre,
                new CategoriaModeracionIA(c.marcada(), c.puntuacion(), c.aplicaTexto(), c.aplicaImagen())));
        evaluacion.completar(resultado.modeloRespuesta(), resultado.marcado(), categorias, decision, vigente(evaluacion));
        evaluaciones.flush();
        if (evaluacion.getEstado() == Estado.OBSOLETA) renovar(evaluacion);
        // También contrastar marcas interpersonales altas: una cita o crítica no debe
        // convertirse en sanción sin comprobar contexto, aunque supere el corte OpenAI.
        if (evaluacion.getEstado() == Estado.COMPLETADA && evaluacion.getTipo() != Tipo.IMAGEN
                && (decision == Decision.REVISION || decision == Decision.BLOQUEADO
                    && politica.requiereContextoInterpersonal(resultado, evaluacion.getTipo())))
            contextual.registrar(evaluacion);
        if (evaluacion.getEstado() == Estado.COMPLETADA && !decisionHumanaVigente(evaluacion))
            retencion.actualizar(evaluacion);
        if (evaluacion.getEstado() == Estado.COMPLETADA && decision != Decision.APROBADO) {
            if (decisionHumanaVigente(evaluacion)) evaluacion.omitirAccion("RESOLUCION_ADMIN_VIGENTE");
            else gestionIncidentes.registrarEvaluacionIA(evaluacion);
        }
        // Solo BLOQUEADO puede actuar; REVISION y fallos conservan su flujo administrativo.
        // La ocultación y su resultado/auditoría se confirman juntos, sin ventana tras el commit.
        aplicarBloqueo(id);
    }
    public void fallar(Long id, UUID token) { bloquear(id).fallar(token); }
    public void fallar(Long id, UUID token, FalloModeracionIA error) {
        var e = bloquear(id);
        if (!e.corresponde(token)) return;
        e.fallar(token, error.getMessage(), error.reintentable(), config.getMaxIntentos(), error.esperaSegundos());
        try {
            if (vigente(e) && !decisionHumanaVigente(e)) {
                retencion.actualizar(e);
                if (e.isReintentosAgotados() && retenida(e)) gestionIncidentes.registrarEvaluacionIA(e);
            }
        } catch (EntradaModeracionIAService.EntradaNoDisponible entrada) {
            e.omitirAccion("ENTRADA_NO_DISPONIBLE_REVISION_ADMIN");
        }
    }
    public void aplazar(Long id, UUID token, Instant hasta) { bloquear(id).aplazar(token, hasta); }

    private void renovar(EvaluacionModeracionIA evaluacion) {
        if (visible(evaluacion.getPublicacion(), evaluacion.getComentario()))
            cola.registrar(evaluacion.getPublicacion().getId(),
                    evaluacion.getComentario() == null ? null : evaluacion.getComentario().getId());
    }

    /** La ruta automática exige las tres compuertas, desactivadas por defecto hasta calibrar. */
    public boolean aplicarBloqueo(Long id) {
        if (!config.isEvaluacionHabilitada() || !config.isAccionesAutomaticasHabilitadas()
                || !config.isPoliticaCalibrada()) return false;
        var evaluacion = bloquear(id);
        if (evaluacion.getAplicadaEn() != null) return false;
        if (evaluacion.getEstado() != Estado.COMPLETADA || evaluacion.getDecision() != Decision.BLOQUEADO) return false;
        if (!vigente(evaluacion)) { evaluacion.obsoleta(); return false; }
        if (decisionHumanaVigente(evaluacion)) {
            evaluacion.omitirAccion("RESOLUCION_ADMIN_VIGENTE");
            return false; // Una decisión humana sobre el mismo contenido conserva su prevalencia.
        }
        var categorias = new LinkedHashMap<String, ProveedorModeracionIA.Categoria>();
        evaluacion.getCategorias().forEach((nombre, c) -> categorias.put(nombre,
                new ProveedorModeracionIA.Categoria(c.isMarcada(), c.getPuntuacion(), c.isAplicaTexto(), c.isAplicaImagen())));
        var resultado = new ProveedorModeracionIA.Resultado(evaluacion.getModeloRespuesta(),
                Boolean.TRUE.equals(evaluacion.getMarcado()), categorias);
        if (politica.requiereContextoInterpersonal(resultado, evaluacion.getTipo())) return false;
        if (politica.decidir(resultado, evaluacion.getTipo()) != Decision.BLOQUEADO) return false;
        moderacion.ocultarPorIA(evaluacion);
        evaluacion.aplicada();
        evaluaciones.flush();
        return true;
    }

    /** Solo al completar una tarea contextual nueva, bajo los locks raíz/evaluación/contextual y en su transacción. */
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public boolean aplicarBloqueoConjunto(EvaluacionContextualGroq contextual) {
        var evaluacion = bloquear(contextual.getEvaluacion().getId());
        if (contextual.isBloqueoConjuntoAplicado() || !politicaConjunta.permite(contextual)) return false;
        if (!vigente(evaluacion)) return false;
        if (decisionHumanaVigente(evaluacion)) return false;
        if (eventos.existsByEvaluacionIa_IdAndAccion(evaluacion.getId(), EventoModeracionExperiencia.Accion.OCULTADO))
            return false;
        moderacion.ocultarPorIAConjunta(contextual);
        // aplicadaEn de OpenAI está reservado por CHECK a su decisión propia BLOQUEADO.
        // Se conserva la decisión original: la ejecución conjunta vive en contextual y auditoría.
        contextual.bloqueoConjuntoAplicado();
        evaluaciones.flush();
        return true;
    }

    private boolean decisionHumanaVigente(EvaluacionModeracionIA evaluacion) {
        var p = evaluacion.getPublicacion(); var c = evaluacion.getComentario();
        String huella = huellas.calcular(p, c);
        var revisado = c == null ? incidentes.findByPublicacion_IdAndComentarioIsNull(p.getId())
                : incidentes.findByComentario_Id(c.getId());
        if (revisado.isPresent() && revisado.get().getEstado() == IncidenteExperiencia.Estado.CERRADO
                && huella.equals(revisado.get().getHuellaRevisada())
                && !eventos.existsByIncidente_IdAndCicloAndAccionAndOrigen(revisado.get().getId(), revisado.get().getCiclo(),
                    EventoModeracionExperiencia.Accion.CERRADO, EventoModeracionExperiencia.Origen.IA)) return true;
        // También respetar moderación ADMIN histórica fuera del flujo de incidentes.
        return c == null ? eventos.existsByPublicacion_IdAndComentarioIsNullAndOrigenAndHuellaContenido(
                p.getId(), EventoModeracionExperiencia.Origen.ADMIN, huella)
                : eventos.existsByComentario_IdAndOrigenAndHuellaContenido(c.getId(), EventoModeracionExperiencia.Origen.ADMIN, huella);
    }

    private EvaluacionModeracionIA bloquear(Long id) {
        PropiedadPublicacionService.validarId(id);
        Long pId = evaluaciones.buscarPublicacionId(id).orElseThrow(PropiedadPublicacionService::noEncontrada);
        bloqueos.bloquear(pId);
        return evaluaciones.bloquear(id).orElseThrow(PropiedadPublicacionService::noEncontrada);
    }
    /** Exclusivo del coordinador interno, siempre dentro de una transacción y bajo raíz. */
    public EvaluacionModeracionIA bloquearParaContextual(Long id) { return bloquear(id); }
    public boolean vigenteParaContextual(EvaluacionModeracionIA e) {
        return e.getEstado() == Estado.COMPLETADA && e.getTipo() != Tipo.IMAGEN
                && e.getDecision() != null && e.getDecision() != Decision.APROBADO
                && e.getAplicadaEn() == null && vigente(e);
    }
    public boolean adminPrioritarioParaContextual(EvaluacionModeracionIA e) { return decisionHumanaVigente(e); }
    private static boolean retenida(EvaluacionModeracionIA e) {
        return e.getComentario() == null ? e.getPublicacion().isRetenidaIA() : e.getComentario().isRetenidaIA();
    }
    private boolean vigente(EvaluacionModeracionIA e) {
        var p = e.getPublicacion(); var c = e.getComentario();
        if (!config.getModelo().equals(e.getModelo()) || !politica.identificador().equals(e.getPolitica())
                || !visible(p, c) || p.getVersion() != e.getVersionPublicacion()
                || (c == null ? p.getVersion() : c.getVersion()) != e.getVersionContenido()
                || !contexto(p, c).equals(e.getHuellaContexto())) return false;
        if (e.getTipo() == Tipo.IMAGEN) {
            var foto = fotos.findByIdAndPublicacion_Id(e.getFotografiaId(), p.getId());
            return foto.isPresent() && foto.get().getArchivo().equals(e.getArchivoImagen())
                    && entradas.huellaImagen(e.getArchivoImagen()).equals(e.getHuellaEntrada());
        }
        String texto = c == null ? p.getDescripcion() : c.getTexto();
        return entradas.huellaTexto(texto).equals(e.getHuellaEntrada());
    }
    private String contexto(PublicacionExperiencia p, ComentarioExperiencia c) {
        String principal = c != null && c.getPrincipal() != null ? String.valueOf(c.getPrincipal().getVersion()) : "-";
        return entradas.huellaTexto(huellas.calcular(p, null) + ":" + principal);
    }
    private static void exigirVisible(PublicacionExperiencia p, ComentarioExperiencia c) {
        // La retención preventiva NO impide evaluar el contenido privado.
        if (!visible(p, c)) throw PropiedadPublicacionService.noEncontrada();
    }
    private static boolean visible(PublicacionExperiencia p, ComentarioExperiencia c) {
        return p.getEliminadaEn() == null && !p.isOculta() && (c == null
                || (c.getEliminadaEn() == null && !c.isOculto() && (c.getPrincipal() == null
                    || (c.getPrincipal().getEliminadaEn() == null && !c.getPrincipal().isOculto()))));
    }
    private static void validarIdentificador(String valor) {
        if (valor == null || valor.isBlank() || valor.length() > 100)
            throw new IllegalArgumentException("Modelo o versión de política no válida");
    }
}
