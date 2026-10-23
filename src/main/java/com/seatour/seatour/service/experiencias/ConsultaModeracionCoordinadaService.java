package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.dto.experiencias.IncidentesDtos.Pagina;
import com.seatour.seatour.dto.experiencias.ModeracionCoordinadaDtos.*;
import com.seatour.seatour.model.experiencias.EvaluacionContextualGroq;
import com.seatour.seatour.repository.experiencias.*;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class ConsultaModeracionCoordinadaService {
    private final ConsultaModeracionIaService iniciales;
    private final EvaluacionContextualGroqRepository contextuales;
    private final IncidenteExperienciaRepository incidentes;
    private final EstadoPreventivoConsultaService estados;

    public ConsultaModeracionCoordinadaService(ConsultaModeracionIaService iniciales,
            EvaluacionContextualGroqRepository contextuales, IncidenteExperienciaRepository incidentes,
            EstadoPreventivoConsultaService estados) {
        this.iniciales = iniciales; this.contextuales = contextuales;
        this.incidentes = incidentes; this.estados = estados;
    }

    public LecturaCoordinada porIncidente(Long id, int pagina, int tamanio, LoginRespuesta actor) {
        // Reutiliza autorización ADMIN y validación de paginación antes de cualquier lectura contextual.
        var base = iniciales.porIncidente(id, pagina, tamanio, actor);
        var incidente = incidentes.findById(id).orElseThrow(PropiedadPublicacionService::noEncontrada);
        var visibilidad = estados.consultar(incidente.getPublicacion().getId(),
                incidente.getComentario() == null ? null : incidente.getComentario().getId(), actor);
        var ids = base.elementos().stream().map(e -> e.id()).toList();
        Map<Long, List<ContextualDetalle>> porInicial = ids.isEmpty() ? Map.of() :
                contextuales.consultarHistorialAdmin(ids).stream().map(this::detalle)
                        .collect(Collectors.groupingBy(ContextualDetalle::evaluacionInicialId));
        var elementos = base.elementos().stream().map(e -> new EvaluacionCoordinadaDetalle(e,
                porInicial.getOrDefault(e.id(), List.of()))).toList();
        var administracion = new SituacionAdministrativa(incidente.getEstado(), incidente.getResolucion(),
                incidente.getVersionRevisada(), incidente.isMedidasTomadas());
        return new LecturaCoordinada(visibilidad, administracion, new Pagina<>(elementos, base.pagina(),
                base.tamanio(), base.haySiguiente(), base.total()));
    }

    private ContextualDetalle detalle(EvaluacionContextualGroq c) {
        String error = errorSeguro(c.getUltimoError());
        boolean cuota = c.getEstado() == EvaluacionContextualGroq.Estado.PENDIENTE
                && Set.of("CUOTA_LOCAL", "LIMITE_PROVEEDOR").contains(error == null ? "" : error);
        return new ContextualDetalle(c.getId(), c.getEvaluacion().getId(), c.getModelo(),
                c.getModeloRespuesta(), c.getPolitica(), c.getEstado(), c.getDecisionContextual(),
                c.getCategoria(), c.getExplicacion(), c.getRevisionHumana(), c.getDecisionFinal(),
                motivoSeguro(c.getMotivo()), cuota, error, c.getCreadaEn(), c.getEvaluadaEn(),
                c.getReintentarEn(), c.getUltimaFallaEn(), c.getIntentos(), c.getFallos(),
                c.isBloqueoConjuntoAplicado(), c.getAplicadaEn());
    }

    private static String errorSeguro(String valor) {
        if (valor == null) return null;
        return Set.of("DESACTIVADO", "SIN_CREDENCIAL", "CONFIGURACION_INVALIDA", "ENTRADA_INVALIDA",
                "PRESUPUESTO_INSUFICIENTE", "CUOTA_LOCAL", "LIMITE_PROVEEDOR", "AUTENTICACION_O_PERMISO",
                "HTTP_PROVEEDOR", "RED_O_TIMEOUT", "RESPUESTA_INVALIDA").contains(valor)
                ? valor : "ERROR_NO_CLASIFICADO";
    }
    private static String motivoSeguro(String valor) {
        if (valor == null) return null;
        return Set.of("SIN_RESULTADO_CONTEXTUAL", "FALLOS_AGOTADOS", "DECISION_CONTEXTUAL_V2",
                "CONSERVADA_DECISION_INICIAL", "RETRY_AFTER_REQUIERE_REVISION", "RESOLUCION_ADMIN_VIGENTE",
                "CONTENIDO_O_EVALUACION_CAMBIO", "CONFIGURACION_CONTEXTUAL_CAMBIO",
                EvaluacionContextualGroq.MOTIVO_BLOQUEO_CONJUNTO,
                EvaluacionContextualGroq.MOTIVO_BLOQUEO_CONJUNTO_ANTERIOR).contains(valor)
                ? valor : "MOTIVO_NO_CLASIFICADO";
    }
}
