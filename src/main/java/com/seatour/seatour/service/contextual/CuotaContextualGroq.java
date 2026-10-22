package com.seatour.seatour.service.contextual;

import org.springframework.stereotype.Component;
import java.time.Instant;
import java.util.ArrayDeque;
import static com.seatour.seatour.service.contextual.FalloContextualGroq.Codigo.*;

/** Limitador exclusivo de este servicio/JVM, sin esperas de hilos ni almacenamiento. */
@Component
public class CuotaContextualGroq {
    private final ConfiguracionContextualGroq config;
    public CuotaContextualGroq(ConfiguracionContextualGroq config) { this.config = config; }
    private final ArrayDeque<Reserva> ventana = new ArrayDeque<>();
    // Una ventana inicial protege de reinicios rápidos con consumo de la JVM anterior.
    private Instant bloqueadoHasta = Instant.now().plusSeconds(61);

    static final class Reserva {
        Instant vence;
        long tokens;
        Reserva(Instant vence, long tokens) { this.vence = vence; this.tokens = tokens; }
    }

    synchronized Reserva reservar(long tokens) {
        Instant ahora = Instant.now();
        ventana.removeIf(r -> !r.vence.isAfter(ahora));
        if (bloqueadoHasta.isAfter(ahora)) throw new FalloContextualGroq(CUOTA_LOCAL, bloqueadoHasta);
        if (tokens < 1 || tokens > config.getTokensPorMinuto()) throw new FalloContextualGroq(PRESUPUESTO_INSUFICIENTE, null);
        long total = ventana.stream().mapToLong(r -> r.tokens).sum();
        if (ventana.size() >= config.getSolicitudesPorMinuto() || total + tokens > config.getTokensPorMinuto()) {
            Instant siguiente = ventana.stream().map(r -> r.vence).min(Instant::compareTo).orElse(ahora.plusSeconds(61));
            // Si todas están en vuelo, reconsultar luego; no persistir Instant.MAX como fecha de cuota.
            if (siguiente.equals(Instant.MAX)) siguiente = ahora.plusSeconds(61);
            throw new FalloContextualGroq(CUOTA_LOCAL, siguiente);
        }
        var reserva = new Reserva(Instant.MAX, tokens);
        ventana.add(reserva);
        return reserva;
    }

    synchronized void contabilizar(Reserva reserva, Long reales) {
        if (reales != null && reales >= 0) reserva.tokens = Math.max(reserva.tokens, reales);
        if (reales != null && reales > config.getTokensPorMinuto()) bloquear(Instant.now().plusSeconds(61));
    }

    synchronized void finalizar(Reserva reserva) {
        // No liberar reservas mientras la llamada sigue en vuelo.
        reserva.vence = Instant.now().plusSeconds(61);
    }

    synchronized void bloquear(Instant hasta) {
        if (hasta.isAfter(bloqueadoHasta)) bloqueadoHasta = hasta;
    }
}
