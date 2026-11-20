package com.seatour.seatour.service.experiencias.ia;

import com.seatour.seatour.service.experiencias.EvaluacionModeracionIAService;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import jakarta.annotation.PreDestroy;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

@Component
public class TrabajadorModeracionIA {
    private static final Logger LOG = LoggerFactory.getLogger(TrabajadorModeracionIA.class);
    private final ConfiguracionModeracionIA config;
    private final ProveedorModeracionIA proveedor;
    private final ColaModeracionIA cola;
    private final EvaluacionModeracionIAService evaluaciones;
    private final EjecutorModeracionIAService ejecutor;
    private final AtomicBoolean activo = new AtomicBoolean();
    private final ExecutorService hilo = Executors.newSingleThreadExecutor(
            Thread.ofPlatform().daemon(true).name("experiencias-moderacion-ia").factory());
    public TrabajadorModeracionIA(ConfiguracionModeracionIA config, ProveedorModeracionIA proveedor,
            ColaModeracionIA cola, EvaluacionModeracionIAService evaluaciones, EjecutorModeracionIAService ejecutor) {
        this.config = config; this.proveedor = proveedor; this.cola = cola;
        this.evaluaciones = evaluaciones; this.ejecutor = ejecutor;
    }
    @Scheduled(fixedDelayString = "${seatour.experiencias.moderacion-ia.intervalo-ms:10000}")
    public void ejecutar() {
        if (!config.isEvaluacionHabilitada() || !proveedor.disponible()) return;
        if (!activo.compareAndSet(false, true)) return;
        try {
            hilo.execute(() -> { try { procesarLote(); } finally { activo.set(false); } });
        } catch (RejectedExecutionException error) { activo.set(false); }
    }
    @PreDestroy
    public void detener() { hilo.shutdownNow(); }
    private void procesarLote() {
        try {
            for (int i = 0; i < config.getLote(); i++) {
                var trabajo = cola.tomar();
                if (trabajo == null) break;
                try {
                    evaluaciones.preparar(trabajo.publicacionId(), trabajo.comentarioId());
                    cola.completar(trabajo);
                } catch (RuntimeException error) { cola.fallar(trabajo); }
            }
            for (Long id : cola.pendientes()) {
                if (!config.isEvaluacionHabilitada() || !proveedor.disponible()) break;
                try { ejecutor.procesar(id); }
                catch (RuntimeException error) { LOG.warn("MODERACION_IA_TRABAJO_PENDIENTE id={}", id); }
            }
        } catch (RuntimeException error) {
            // No imprimir mensajes, causas, cabeceras o cuerpos de errores externos.
            LOG.warn("MODERACION_IA_COLA_NO_DISPONIBLE");
        }
    }
}
