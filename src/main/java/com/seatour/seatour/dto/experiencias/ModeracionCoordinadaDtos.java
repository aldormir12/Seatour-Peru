package com.seatour.seatour.dto.experiencias;

import com.seatour.seatour.dto.contextual.ContextualDtos;
import com.seatour.seatour.model.experiencias.EvaluacionContextualGroq;
import com.seatour.seatour.model.experiencias.EvaluacionModeracionIA;
import com.seatour.seatour.model.experiencias.IncidenteExperiencia;
import java.time.Instant;
import java.util.List;

/** Lectura ADMIN; decisiones persistidas, nunca calculadas al consultar. */
public final class ModeracionCoordinadaDtos {
    private ModeracionCoordinadaDtos() {}
    public record ContextualDetalle(Long id, Long evaluacionInicialId,
            String modelo, String modeloRespuesta, String politica,
            EvaluacionContextualGroq.Estado estado,
            ContextualDtos.Decision decisionContextual, ContextualDtos.Categoria categoria,
            String explicacion, Boolean revisionHumana,
            EvaluacionModeracionIA.Decision decisionFinalRegistrada, String motivo,
            boolean pendientePorCuota, String ultimoError,
            Instant creadaEn, Instant evaluadaEn, Instant reintentarEn, Instant ultimaFallaEn,
            int intentos, int fallos, boolean bloqueoAutomaticoAplicado, Instant aplicadaEn) {}
    /** Lista vacía significa ausencia de tarea registrada para esta evaluación, no aprobación. */
    public record EvaluacionCoordinadaDetalle(IncidentesDtos.EvaluacionIaDetalle inicial,
            List<ContextualDetalle> contextuales) {}
    public record SituacionAdministrativa(IncidenteExperiencia.Estado estado,
            IncidenteExperiencia.Resolucion resolucion, Long versionRevisada, boolean medidasTomadas) {}
    /** La visibilidad es actual; las decisiones pertenecen a sus versiones históricas. */
    public record LecturaCoordinada(EstadoPreventivoRespuesta visibilidad,
            SituacionAdministrativa administracion,
            IncidentesDtos.Pagina<EvaluacionCoordinadaDetalle> evaluaciones) {}
}
