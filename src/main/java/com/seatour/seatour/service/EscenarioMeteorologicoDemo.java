package com.seatour.seatour.service;

import com.seatour.seatour.dto.EvaluacionMeteorologicaRespuesta.PerfilAplicado;
import com.seatour.seatour.dto.MejorOpcionRespuesta.Condiciones;
import com.seatour.seatour.dto.MejorOpcionRespuesta.Ventana;
import com.seatour.seatour.model.EstadoSalida;
import com.seatour.seatour.model.SalidaProgramada;
import org.springframework.stereotype.Component;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.locks.ReentrantLock;

/** Estado efímero: nunca sustituye ni escribe el pronóstico de Open-Meteo. */
@Component
public class EscenarioMeteorologicoDemo {
    public static final String FUENTE = "SIMULACION_DEMO";
    public static final String TIPO = "METEOROLOGIA_SIMULACION";
    public static final ZoneId ZONA = ZoneId.of("America/Lima");
    final ReentrantLock bloqueo = new ReentrantLock(true);
    private volatile Contexto contexto;
    private final ThreadLocal<Contexto> provisional = new ThreadLocal<>();

    public record Contexto(String id, Long administradorId, LocalDate desde, LocalDate hastaExclusiva) {
        boolean contiene(LocalDate fecha) {
            return fecha != null && !fecha.isBefore(desde) && fecha.isBefore(hastaExclusiva)
                    && LocalDate.now(ZONA).isBefore(hastaExclusiva);
        }
    }

    Contexto contexto() { return provisional.get() == null ? contexto : provisional.get(); }
    void preparar(Contexto valor) { provisional.set(valor); }
    void descartar() { provisional.remove(); }
    void establecer(Contexto valor) { contexto = valor; }
    Contexto nuevo(Long administradorId) {
        var desde = LocalDate.now(ZONA);
        return new Contexto(UUID.randomUUID().toString(), administradorId, desde, desde.plusDays(7));
    }
    public boolean aplica(SalidaProgramada salida) {
        return salida != null && salida.isEsDemo() && salida.getEstado() == EstadoSalida.PROGRAMADA
                && aplicaFecha(salida.getFecha());
    }
    public boolean aplicaFecha(LocalDate fecha) {
        var actual = contexto();
        return actual != null && actual.contiene(fecha);
    }

    public Condiciones condiciones(Ventana ventana, PerfilAplicado perfil) {
        var ahora = Instant.now();
        int horas = Math.toIntExact(ChronoUnit.HOURS.between(ventana.inicio().truncatedTo(ChronoUnit.HOURS),
                ventana.fin().minusNanos(1).truncatedTo(ChronoUnit.HOURS)) + 1);
        var limites = perfil.criterios().favorables();
        return new Condiciones("COMPLETO", Math.max(4.0, limites.oleajeMaximoMetros() * 2 + 1),
                Math.max(65.0, limites.vientoMaximoKmh() * 2 + 10), 100.0,
                "COMPLETO", horas, horas, List.of(FUENTE), ahora, ahora.plusSeconds(900),
                ZONA.getId(), Map.of("oleaje", "m", "viento", "km/h", "visibilidad", "m"));
    }
}
