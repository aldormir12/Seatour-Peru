package com.seatour.seatour.service.contextual;

import com.seatour.seatour.dto.contextual.ContextualDtos;
import com.seatour.seatour.model.experiencias.EvaluacionContextualGroq;
import com.seatour.seatour.repository.experiencias.EvaluacionContextualGroqRepository;
import com.seatour.seatour.service.experiencias.EvaluacionModeracionIAService;
import com.seatour.seatour.service.experiencias.IncidenteExperienciaService;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.Instant;
import java.util.*;
import static com.seatour.seatour.model.experiencias.EvaluacionContextualGroq.Estado.*;

@Service
@Transactional
public class CoordinacionContextualGroq {
    public record Trabajo(Long id, UUID token, String texto) {}
    private final EvaluacionContextualGroqRepository cola;
    private final EvaluacionModeracionIAService iniciales;
    private final IncidenteExperienciaService incidentes;
    private final ConfiguracionContextualGroq config;
    private final ServicioContextualGroq groq;
    private final com.seatour.seatour.service.experiencias.PublicacionCondicionadaService retencion;
    public CoordinacionContextualGroq(EvaluacionContextualGroqRepository cola,
            EvaluacionModeracionIAService iniciales, IncidenteExperienciaService incidentes,
            ConfiguracionContextualGroq config, ServicioContextualGroq groq,
            com.seatour.seatour.service.experiencias.PublicacionCondicionadaService retencion) {
        this.cola = cola; this.iniciales = iniciales; this.incidentes = incidentes;
        this.config = config; this.groq = groq;
        this.retencion = retencion;
    }
    @Transactional(readOnly = true)
    public List<Long> pendientes() {
        if (cola.pausaProveedor(Instant.now()).isPresent()) return List.of();
        return cola.pendientes(Instant.now(), PENDIENTE, EN_PROCESO, PageRequest.of(0, 3));
    }
    public Trabajo tomar(Long id) {
        if (!config.isHabilitado()) return null;
        // Volver a consultar entre elementos de un lote que acaba de recibir 429.
        if (cola.pausaProveedor(Instant.now()).isPresent()) return null;
        var c = bloquear(id);
        UUID token = c.tomar();
        if (token == null) {
            if (c.getEstado() == SUSPENDIDA && validar(c)) {
                cola.flush();
                retencion.actualizar(c.getEvaluacion());
            }
            return null;
        }
        if (!validar(c)) return null;
        cola.flush();
        return new Trabajo(id, token, c.getEvaluacion().getTexto());
    }
    public void completar(Trabajo trabajo, ContextualDtos.Resultado resultado) {
        var c = bloquear(trabajo.id());
        if (!c.corresponde(trabajo.token())) return;
        c.registrar(resultado); // Conservar evidencia incluso cuando ya no se puede aplicar.
        if (!validar(c)) return;
        if (!config.isHabilitado() || !c.getModelo().equals(resultado.modelo())
                || !c.getPolitica().equals(resultado.versionPolitica())
                || !c.getHuellaPolitica().equals(resultado.huellaPolitica())) {
            c.terminar(OBSOLETA, "CONFIGURACION_CONTEXTUAL_CAMBIO");
            cola.flush();
            retencion.actualizar(c.getEvaluacion());
            return;
        }
        c.completar();
        cola.flush();
        retencion.actualizar(c.getEvaluacion());
        // Misma raíz bloqueada: decisión ADMIN no puede adelantarse entre comprobación y auditoría.
        boolean aplicada = iniciales.aplicarBloqueoConjunto(c);
        incidentes.registrarResultadoContextualIA(c.getEvaluacion(), c.getId(), c.getDecisionFinal(), aplicada);
    }
    public void fallar(Trabajo trabajo, FalloContextualGroq error) {
        var c = bloquear(trabajo.id());
        if (!c.corresponde(trabajo.token()) || !validar(c)) return;
        boolean sinSolicitud = switch (error.getCodigo()) {
            case CUOTA_LOCAL, DESACTIVADO, SIN_CREDENCIAL -> true;
            default -> false;
        };
        boolean temporal = switch (error.getCodigo()) {
            case CUOTA_LOCAL, DESACTIVADO, SIN_CREDENCIAL, LIMITE_PROVEEDOR,
                 RED_O_TIMEOUT, HTTP_PROVEEDOR -> true;
            default -> false;
        };
        Instant hasta = error.getNoAntesDe();
        if (sinSolicitud && error.getCodigo() != FalloContextualGroq.Codigo.CUOTA_LOCAL)
            hasta = Instant.now().plusSeconds(900);
        c.fallar(error.getCodigo().name(), hasta, temporal, sinSolicitud);
        cola.flush();
        retencion.actualizar(c.getEvaluacion());
    }
    private boolean validar(EvaluacionContextualGroq c) {
        if (iniciales.adminPrioritarioParaContextual(c.getEvaluacion())) {
            c.terminar(ADMIN_PRIORITARIO, "RESOLUCION_ADMIN_VIGENTE"); return false;
        }
        if (!iniciales.vigenteParaContextual(c.getEvaluacion())) {
            c.terminar(OBSOLETA, "CONTENIDO_O_EVALUACION_CAMBIO"); return false;
        }
        if (!Objects.equals(c.getModelo(), config.getModelo())
                || !c.getPolitica().equals(groq.versionPolitica())
                || !c.getHuellaPolitica().equals(groq.huellaPolitica())) {
            c.terminar(OBSOLETA, "CONFIGURACION_CONTEXTUAL_CAMBIO");
            cola.flush();
            retencion.actualizar(c.getEvaluacion());
            return false;
        }
        return true;
    }
    private EvaluacionContextualGroq bloquear(Long id) {
        Long inicial = cola.evaluacionId(id).orElseThrow(() -> new IllegalStateException("CONTEXTUAL_NO_EXISTE"));
        // Respetar orden: reserva/publicación -> evaluación inicial -> evaluación contextual.
        iniciales.bloquearParaContextual(inicial);
        return cola.bloquear(id).orElseThrow(() -> new IllegalStateException("CONTEXTUAL_NO_EXISTE"));
    }
}
