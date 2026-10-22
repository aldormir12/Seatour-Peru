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
                try {
                    // No hay transacción, entidad administrada ni bloqueo mientras se llama HTTP.
                    var resultado = groq.evaluar(new ContextualDtos.Solicitud(trabajo.texto(), null));
                    coordinacion.completar(trabajo, resultado);
                } catch (FalloContextualGroq error) { coordinacion.fallar(trabajo, error); }
                catch (RuntimeException error) {
                    coordinacion.fallar(trabajo, new FalloContextualGroq(
                            FalloContextualGroq.Codigo.RESPUESTA_INVALIDA, null));
                }
            }
        } catch (RuntimeException error) {
            // La lease permite recuperación; no imprimir causas, cuerpos ni contenido.
            LOG.warn("CONTEXTUAL_GROQ_COLA_NO_DISPONIBLE");
        }
    }
    @PreDestroy public void detener() { hilo.shutdownNow(); }
}
