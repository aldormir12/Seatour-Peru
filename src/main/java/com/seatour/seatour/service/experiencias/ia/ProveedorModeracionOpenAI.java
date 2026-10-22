package com.seatour.seatour.service.experiencias.ia;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import java.net.http.HttpClient;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Component
@ConditionalOnProperty(prefix = "seatour.experiencias.moderacion-ia", name = "proveedor",
        havingValue = "openai", matchIfMissing = true)
public class ProveedorModeracionOpenAI implements ProveedorModeracionIA {
    private final ConfiguracionModeracionIA config;
    // Exclusivamente entorno del proceso. No es una propiedad Spring ni tiene getter.
    private final String clave = System.getenv("OPENAI_API_KEY");
    private final RestClient cliente;
    public ProveedorModeracionOpenAI(ConfiguracionModeracionIA config) {
        this.config = config;
        var http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NEVER).build();
        var fabrica = new JdkClientHttpRequestFactory(http);
        fabrica.setReadTimeout(Duration.ofSeconds(30));
        cliente = RestClient.builder().requestFactory(fabrica).build();
    }
    @Override public boolean disponible() {
        return config.isEvaluacionHabilitada() && clave != null && !clave.isBlank();
    }
    @Override public Resultado evaluar(Solicitud solicitud) {
        if (!disponible()) throw new FalloModeracionIA("PROVEEDOR_NO_DISPONIBLE", false, 0);
        if (!"omni-moderation-latest".equals(solicitud.modelo()))
            throw new FalloModeracionIA("MODELO_NO_ADMITIDO", false, 0);
        Object input;
        if (solicitud.tipo() == Entrada.IMAGEN) {
            if (solicitud.imagen() == null || solicitud.imagen().length == 0 || solicitud.imagen().length > 10 * 1024 * 1024
                    || !Set.of("image/jpeg", "image/png", "image/webp").contains(solicitud.tipoMime()))
                throw new FalloModeracionIA("IMAGEN_NO_ADMITIDA", false, 0);
            input = List.of(Map.of("type", "image_url", "image_url", Map.of("url",
                    "data:" + solicitud.tipoMime() + ";base64," + Base64.getEncoder().encodeToString(solicitud.imagen()))));
        } else {
            if (solicitud.texto() == null || solicitud.texto().isBlank())
                throw new FalloModeracionIA("TEXTO_VACIO", false, 0);
            input = solicitud.texto();
        }
        try {
            // La API no acepta selección de categorías. Nunca se envían categorías ni datos de autor.
            var respuesta = cliente.post().uri("https://api.openai.com/v1/moderations")
                    .contentType(MediaType.APPLICATION_JSON).headers(h -> h.setBearerAuth(clave))
                    .body(Map.of("model", solicitud.modelo(), "input", input))
                    .retrieve().onStatus(s -> !s.is2xxSuccessful(), (peticion, r) -> {
                        int estado = r.getStatusCode().value();
                        throw new FalloModeracionIA("OPENAI_HTTP_" + estado,
                                estado == 408 || estado == 429 || estado >= 500,
                                espera(r.getHeaders().getFirst("Retry-After")));
                    }).body(Map.class);
            return interpretar(respuesta, solicitud.tipo());
        } catch (FalloModeracionIA error) { throw error; }
        catch (org.springframework.web.client.ResourceAccessException error) {
            throw new FalloModeracionIA("OPENAI_RED_O_TIMEOUT", true, 0);
        } catch (RuntimeException error) {
            throw new FalloModeracionIA("OPENAI_RESPUESTA_INVALIDA", true, 0);
        }
    }
    private static Resultado interpretar(Map<?, ?> respuesta, Entrada entrada) {
        if (respuesta == null || !(respuesta.get("model") instanceof String modelo)
                || !(respuesta.get("results") instanceof List<?> resultados) || resultados.size() != 1
                || !(resultados.getFirst() instanceof Map<?, ?> r) || !(r.get("flagged") instanceof Boolean marcado)
                || !(r.get("categories") instanceof Map<?, ?> categorias)
                || !(r.get("category_scores") instanceof Map<?, ?> puntuaciones)
                || !(r.get("category_applied_input_types") instanceof Map<?, ?> modalidades)
                || !categorias.keySet().equals(puntuaciones.keySet()) || !categorias.keySet().equals(modalidades.keySet()))
            throw new FalloModeracionIA("OPENAI_RESPUESTA_INVALIDA", true, 0);
        Map<String, Categoria> salida = new LinkedHashMap<>();
        for (var e : categorias.entrySet()) {
            if (!(e.getKey() instanceof String nombre) || !(e.getValue() instanceof Boolean marcada)
                    || !(puntuaciones.get(nombre) instanceof Number numero)
                    || !(modalidades.get(nombre) instanceof List<?> tipos)
                    || tipos.stream().anyMatch(t -> !"text".equals(t) && !"image".equals(t)))
                throw new FalloModeracionIA("OPENAI_RESPUESTA_INVALIDA", true, 0);
            double score = numero.doubleValue();
            if (!Double.isFinite(score) || score < 0 || score > 1)
                throw new FalloModeracionIA("OPENAI_RESPUESTA_INVALIDA", true, 0);
            // Un cero de una categoría no soportada NO constituye aprobación de esa categoría.
            boolean texto = tipos.contains("text"), imagen = tipos.contains("image");
            salida.put(nombre, new Categoria(marcada, score, texto, imagen));
        }
        if (salida.values().stream().noneMatch(c -> entrada == Entrada.IMAGEN ? c.aplicaImagen() : c.aplicaTexto()))
            throw new FalloModeracionIA("OPENAI_MODALIDAD_AUSENTE", true, 0);
        var resultado = new Resultado(modelo, marcado, salida);
        PoliticaModeracionIA.validar(resultado);
        return resultado;
    }
    private static long espera(String cabecera) {
        if (cabecera == null) return 0;
        try { return Math.max(0, Math.min(86400, Long.parseLong(cabecera))); }
        catch (NumberFormatException error) {
            try { return Math.max(0, Math.min(86400, Duration.between(Instant.now(),
                    ZonedDateTime.parse(cabecera, DateTimeFormatter.RFC_1123_DATE_TIME).toInstant()).getSeconds())); }
            catch (RuntimeException ignorado) { return 0; }
        }
    }
}
