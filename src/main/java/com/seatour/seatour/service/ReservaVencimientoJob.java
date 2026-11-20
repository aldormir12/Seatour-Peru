package com.seatour.seatour.service;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

@Component
public class ReservaVencimientoJob {
    private static final Logger log = LoggerFactory.getLogger(ReservaVencimientoJob.class);
    private final ReservaVencimientoService vencimientos;
    public ReservaVencimientoJob(ReservaVencimientoService vencimientos) { this.vencimientos = vencimientos; }
    @Scheduled(initialDelay = 1000, fixedDelayString = "${seatour.reservas.expiracion-intervalo-ms:15000}")
    public void expirar() {
        for (Long id : vencimientos.candidatas()) {
            try { vencimientos.expirar(id); }
            catch (RuntimeException error) { log.warn("No se pudo expirar la reserva {}", id, error); }
        }
    }
}
