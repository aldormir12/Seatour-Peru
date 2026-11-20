package com.seatour.seatour.dto.experiencias;

import com.seatour.seatour.model.experiencias.*;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;

/** Contratos separados: la confirmación pública nunca expone el expediente ni denunciantes. */
public final class IncidentesDtos {
    private IncidentesDtos() {}
    public enum TipoContenidoFiltro { PUBLICACION, COMENTARIO, RESPUESTA }
    public record ConteoDecisionIa(String proveedor, String estado, String decision, long total) {}
    public record ConteoMotivoIa(String proveedor, String categoria, long total) {}
    public record ConteoAccionModeracion(String origen, String accion, long total) {}
    public record ConteoResolucionModeracion(IncidenteExperiencia.Resolucion resolucion, long total) {}
    public record ReporteModeracion(Instant consultadoEn, List<ConteoDecisionIa> decisiones,
            List<ConteoMotivoIa> motivos, List<ConteoAccionModeracion> acciones,
            List<ConteoResolucionModeracion> resoluciones) {}
    public record IndicadoresIncidentes(long abiertos, long enRevision, long cerrados, long pendientesAtencion,
            ReporteModeracion reporte) {}
    public record DenunciaSolicitud(@NotNull DenunciaExperiencia.Motivo motivo, @Size(max = 1000) String detalle) {
        public DenunciaSolicitud { detalle = detalle == null || detalle.isBlank() ? null : detalle.strip(); }
    }
    public record DenunciaConfirmacion(String codigo, String mensaje, boolean registrada,
            boolean yaRevisado, boolean medidasTomadas) {}
    public record GestionSolicitud(@NotNull @PositiveOrZero Long version,
            @NotNull @PositiveOrZero Long versionContenido, @NotNull IncidenteExperiencia.Resolucion resolucion,
            DenunciaExperiencia.Motivo motivo, boolean correccionExcepcional) {}
    public record OcultacionTemporalSolicitud(@NotNull @PositiveOrZero Long version,
            @NotNull @PositiveOrZero Long versionContenido) {}
    /** Contexto exclusivo de ADMIN; nunca serializa entidades ni datos de contacto. */
    public record ReferenciaContenido(Long id, String autorNombre, String extracto, boolean eliminado, boolean oculto,
            EstadoPublicacionIA estadoPublicacionIA) {
        public ReferenciaContenido(Long id, String autorNombre, String extracto, boolean eliminado, boolean oculto) {
            this(id, autorNombre, extracto, eliminado, oculto, EstadoPublicacionIA.PUBLICADO);
        }
    }
    public record IncidenteResumen(Long id, Long publicacionId, Long comentarioId, String tipoContenido,
            IncidenteExperiencia.Estado estado, int ciclo, long version, long versionContenido,
            IncidenteExperiencia.Resolucion resolucion, Long versionRevisada, boolean medidasTomadas,
            boolean oculto, boolean visiblePublicamente, boolean eliminado, long denunciasCiclo, long denunciasTotal,
            Instant creadaEn, Instant actualizadaEn, Instant cerradaEn,
            ReferenciaContenido contenido, ReferenciaContenido publicacionAsociada, ReferenciaContenido comentarioPadre,
            boolean ocultadoAutomaticamenteIa, boolean cierreAutomaticoIa) {}
    public record IncidenteDetalle(IncidenteResumen incidente, String contenidoActual, String huellaActual,
            Long autorId, String autorNombre) {}
    public record DenunciaDetalle(Long id, Long denuncianteId, int ciclo, DenunciaExperiencia.Motivo motivo,
            String detalle, String evidencia, String huellaContenido, long versionContenido, Instant creadaEn) {}
    public record EventoDetalle(Long id, Long actorId, Long evaluacionIaId, Integer ciclo, EventoModeracionExperiencia.Origen origen,
            EventoModeracionExperiencia.Accion accion, IncidenteExperiencia.Estado estadoAnterior,
            IncidenteExperiencia.Estado estadoNuevo, IncidenteExperiencia.Resolucion resolucion, Boolean medidasTomadas,
            Boolean ocultoAnterior, Boolean ocultoNuevo, String detalle, String evidencia,
            String huellaContenido, long versionContenido, Instant creadaEn) {}
    public record Pagina<T>(List<T> elementos, int pagina, int tamanio, boolean haySiguiente, long total) {}
    public record CategoriaIaDetalle(String categoria, boolean marcada, double puntuacion,
            boolean aplicaTexto, boolean aplicaImagen) {}
    /** Lectura administrativa: sin texto, archivo local, token de trabajo ni respuesta HTTP del proveedor.
     * coincideVersionActual compara solo @Version; no certifica vigencia de huellas, configuración o política. */
    public record EvaluacionIaDetalle(Long id, Long publicacionId, Long comentarioId, Long fotografiaId,
            EvaluacionModeracionIA.Tipo tipo, String modelo, String modeloRespuesta, String politica,
            EvaluacionModeracionIA.Estado estado, EvaluacionModeracionIA.Decision decision, Boolean marcado,
            long versionContenido, long versionPublicacion, boolean coincideVersionActual,
            Instant solicitadaEn, Instant iniciadaEn, Instant evaluadaEn, Instant aplicadaEn,
            int intentos, boolean reintentosAgotados, Instant reintentarEn, Instant ultimaFallaEn,
            String ultimoError, String motivoNoAplicacion, List<CategoriaIaDetalle> categorias) {}
}
