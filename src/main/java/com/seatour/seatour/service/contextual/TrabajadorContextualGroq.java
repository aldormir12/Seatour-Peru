package com.seatour.seatour.service.contextual;

import com.seatour.seatour.dto.contextual.ContextualDtos;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

/** El scheduler solo despierta un hilo dedicado; no ocupa el trabajador OpenAI. */
@Component
public class TrabajadorContextualGroq {
    private static final Logger LOG = LoggerFactory.getLogger(TrabajadorContextualGroq.class);
    private final ConfiguracionContextualGroq config;
    private final CoordinacionContextualGroq coordinacion;
    private final ServicioContextualGroq groq;
    private final AtomicBoolean activo = new AtomicBoolean();
    private final ExecutorService hilo = Executors.newSingleThreadExecutor(
            Thread.ofPlatform().daemon(true).name("experiencias-contextual-groq").factory());
    public TrabajadorContextualGroq(ConfiguracionContextualGroq config,
            CoordinacionContextualGroq coordinacion, ServicioContextualGroq groq) {
        this.config = config; this.coordinacion = coordinacion; this.groq = groq;
    }
    @Scheduled(fixedDelay = 15000)
    public void despertar() {
        if (!config.isHabilitado() || !activo.compareAndSet(false, true)) return;
        try { hilo.execute(() -> { try { procesar(); } finally { activo.set(false); } }); }
        catch (RejectedExecutionException error) { activo.set(false); }
    }
    private void procesar() {
        try {
            for (Long id : coordinacion.pendientes()) {
                if (!config.isHabilitado() || Thread.currentThread().isInterrupted()) break;
                var trabajo = coordinacion.tomar(id);
                if (trabajo == null) continue;
                String fase = "evaluacion";
                try {
                    // No hay transacción, entidad administrada ni bloqueo mientras se llama HTTP.
                    var resultado = groq.evaluar(new ContextualDtos.Solicitud(trabajo.texto(), null));
                    fase = "finalizacion";
                    coordinacion.completar(trabajo, resultado);
                } catch (FalloContextualGroq error) {
                    registrarFallo(id, fase, error);
                    coordinacion.fallar(trabajo, error);
                }
                catch (RuntimeException error) {
                    var fallo = new FalloContextualGroq(FalloContextualGroq.Codigo.RESPUESTA_INVALIDA,
                            null, FalloContextualGroq.Diagnostico.EXCEPCION_INTERNA, fase, null, error);
                    registrarFallo(id, fase, fallo);
                    coordinacion.fallar(trabajo, fallo);
                }
            }
        } catch (RuntimeException error) {
            // La lease permite recuperación; solo tipos técnicos, nunca el Throwable completo.
            LOG.warn("CONTEXTUAL_GROQ_COLA_NO_DISPONIBLE causa_tecnica={}", FalloContextualGroq.causaTecnica(error));
        }
    }
    private static void registrarFallo(Long id, String fase, FalloContextualGroq error) {
        // ID interno contextual para correlacionar con el incidente, sin IDs de usuario ni texto.
        if (error.getCodigo() == FalloContextualGroq.Codigo.CUOTA_LOCAL) {
            LOG.debug("CONTEXTUAL_GROQ_FALLO contextual_id={} fase={} codigo={}", id, fase, error.getCodigo());
            return;
        }
        LOG.warn("CONTEXTUAL_GROQ_FALLO contextual_id={} fase={} codigo={} diagnostico={} campo={} http_status={} causa_tecnica={} decision_sugerida={} revision_humana={}",
                id, fase, error.getCodigo(), error.getDiagnostico(), error.getCampo(),
                error.getStatusHttp(), error.getCausaTecnica(), error.getDecisionSugerida(), error.getRevisionHumana());
    }
    @PreDestroy public void detener() { hilo.shutdownNow(); }
}
