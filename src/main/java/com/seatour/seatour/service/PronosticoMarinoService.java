package com.seatour.seatour.service;

import com.seatour.seatour.dto.MejorOpcionRespuesta.Condiciones;
import com.seatour.seatour.model.ZonaMaritima;
import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.Instant;
import java.time.Duration;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.ArrayList;
import java.util.HashMap;

@Service
public class PronosticoMarinoService {
    private final RestClient cliente;

    public PronosticoMarinoService() {
        var fabrica = new SimpleClientHttpRequestFactory();
        fabrica.setConnectTimeout(2000);
        fabrica.setReadTimeout(2000);
        cliente = RestClient.builder().requestFactory(fabrica).build();
    }

    public record Pronostico(Map<String, List<Object>> hourly,
            @JsonProperty("hourly_units") Map<String, String> unidades) {}
    public record Datos(Pronostico meteorologico, Pronostico marino, Instant consultadoEn) {}

    public Datos consultar(ZonaMaritima zona, LocalDate fecha) {
        return consultar(zona, fecha, fecha);
    }

    public Datos consultar(ZonaMaritima zona, LocalDate desde, LocalDate hasta) {
        // Mismos puntos costeros y contrato horario que OceanService.
        String coordenadas = switch (zona) {
            case MANCORA -> "latitude=-4.107&longitude=-81.05";
            case LOS_ORGANOS -> "latitude=-4.179&longitude=-81.131";
            case EL_NURO -> "latitude=-4.213&longitude=-81.173";
            case CABO_BLANCO -> "latitude=-4.25&longitude=-81.231";
            case TALARA -> "latitude=-4.58&longitude=-81.28";
        };
        Instant consultadoEn = Instant.now();
        return new Datos(
                obtenerRango("https://api.open-meteo.com/v1/forecast", coordenadas, desde, hasta,
                        Map.of("wind_speed_10m", "km/h", "visibility", "m"), "&wind_speed_unit=kmh"),
                obtenerRango("https://marine-api.open-meteo.com/v1/marine", coordenadas, desde, hasta,
                        Map.of("wave_height", "m"), "&cell_selection=sea"), consultadoEn);
    }

    private Pronostico obtenerRango(String url, String coordenadas, LocalDate desde, LocalDate hasta,
            Map<String, String> unidades, String extras) {
        Map<String, List<Object>> hourly = new HashMap<>();
        hourly.put("time", new ArrayList<>());
        unidades.keySet().forEach(campo -> hourly.put(campo, new ArrayList<>()));
        // Consultar cada día conserva el día cubierto si el siguiente excede el horizonte del proveedor.
        for (LocalDate fecha = desde; !fecha.isAfter(hasta); fecha = fecha.plusDays(1)) {
            var diario = obtener(url + "?" + coordenadas + "&timezone=America%2FLima&start_date=" + fecha
                    + "&end_date=" + fecha + "&hourly=" + String.join(",", unidades.keySet()) + extras);
            if (diario == null || diario.hourly() == null || diario.hourly().get("time") == null) continue;
            var horas = diario.hourly().get("time");
            for (int i = 0; i < horas.size(); i++) {
                if (!(horas.get(i) instanceof String texto) || !texto.startsWith(fecha + "T")) continue;
                hourly.get("time").add(texto);
                for (var campo : unidades.keySet()) {
                    var valores = diario.hourly().get(campo);
                    boolean unidadValida = diario.unidades() != null
                            && unidades.get(campo).equals(diario.unidades().get(campo));
                    hourly.get(campo).add(unidadValida && valores != null && i < valores.size() ? valores.get(i) : null);
                }
            }
        }
        return new Pronostico(hourly, unidades);
    }

    private Pronostico obtener(String url) {
        try {
            return cliente.get().uri(java.net.URI.create(url)).retrieve().body(Pronostico.class);
        } catch (RestClientException ex) {
            // Un proveedor caído o una fecha fuera de cobertura no impiden recomendar.
            return null;
        }
    }

    public Condiciones condiciones(Datos datos, LocalDateTime inicio, LocalDateTime fin) {
        Double oleaje = null, viento = null, visibilidad = null;
        int esperadas = 0, completas = 0;
        for (var hora = inicio.truncatedTo(ChronoUnit.HOURS); hora.isBefore(fin); hora = hora.plusHours(1)) {
            Double o = valor(datos == null ? null : datos.marino(), "wave_height", "m", hora);
            Double v = valor(datos == null ? null : datos.meteorologico(), "wind_speed_10m", "km/h", hora);
            Double vis = valor(datos == null ? null : datos.meteorologico(), "visibility", "m", hora);
            esperadas++;
            if (o != null && v != null && vis != null) completas++;
            if (o != null) oleaje = oleaje == null ? o : Math.max(oleaje, o);
            if (v != null) viento = viento == null ? v : Math.max(viento, v);
            if (vis != null) visibilidad = visibilidad == null ? vis : Math.min(visibilidad, vis);
        }
        String cobertura = oleaje == null && viento == null && visibilidad == null ? "NO_DISPONIBLE"
                : esperadas > 0 && completas == esperadas ? "COMPLETO" : "PARCIAL";
        Instant consultadoEn = datos == null ? null : datos.consultadoEn();
        // Vigencia de la consulta local; no representa la fecha de emisión del modelo.
        Instant vigenteHasta = consultadoEn == null ? null : consultadoEn.plus(Duration.ofHours(1));
        String estado = !"NO_DISPONIBLE".equals(cobertura)
                && (vigenteHasta == null || !Instant.now().isBefore(vigenteHasta)) ? "DESACTUALIZADO" : cobertura;
        return new Condiciones(estado, oleaje, viento, visibilidad, cobertura, esperadas, completas,
                List.of("Open-Meteo", "Open-Meteo Marine"), consultadoEn, vigenteHasta, "America/Lima",
                Map.of("oleaje", "m", "viento", "km/h", "visibilidad", "m"));
    }

    private Double valor(Pronostico datos, String variable, String unidad, LocalDateTime hora) {
        if (datos == null || datos.hourly() == null) return null;
        if (datos.unidades() == null || !unidad.equals(datos.unidades().get(variable))) return null;
        var horas = datos.hourly().get("time");
        var valores = datos.hourly().get(variable);
        if (horas == null || valores == null) return null;
        // Comparar fechas parseadas admite tanto HH:mm como HH:mm:ss, incluso a medianoche.
        int indice = -1;
        for (int i = 0; i < horas.size(); i++) {
            if (!(horas.get(i) instanceof String texto)) continue;
            try {
                if (hora.equals(LocalDateTime.parse(texto))) { indice = i; break; }
            } catch (java.time.format.DateTimeParseException ex) { /* Hora inválida: sin cobertura. */ }
        }
        if (indice < 0 || indice >= valores.size() || !(valores.get(indice) instanceof Number numero)) return null;
        double valor = numero.doubleValue();
        return Double.isFinite(valor) && valor >= 0 ? valor : null;
    }
}
