package com.seatour.seatour.service.contextual;

import com.seatour.seatour.dto.contextual.ContextualDtos.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;

import static com.seatour.seatour.service.contextual.FalloContextualGroq.Codigo.*;

/** Servicio interno opt-in. No publica endpoints, persiste datos ni toma medidas. */
@Service
public class ServicioContextualGroq {
    private static final String ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
    private static final String VERSION_POLITICA = "local-contextual-v1";
    private static final Set<String> CAMPOS = Set.of("decision_sugerida", "categoria", "explicacion_breve", "revision_humana");
    private final ConfiguracionContextualGroq config;
    private final CuotaContextualGroq cuota;
    private final RestClient cliente;
    private final JsonMapper json = JsonMapper.builder().build();
    private final String politica;
    private final String huellaPolitica;

    public ServicioContextualGroq(ConfiguracionContextualGroq config, CuotaContextualGroq cuota) {
        this.config = config;
        this.cuota = cuota;
        try (var stream = new ClassPathResource("contextual-groq/politica.txt").getInputStream()) {
            byte[] bytes = stream.readAllBytes();
            politica = new String(bytes, StandardCharsets.UTF_8);
            huellaPolitica = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (Exception error) {
            throw new IllegalStateException("Recurso de política contextual no disponible");
        }
        var http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(config.getConexionSegundos()))
                .followRedirects(HttpClient.Redirect.NEVER).build();
        var factory = new JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(Duration.ofSeconds(config.getLecturaSegundos()));
        cliente = RestClient.builder().requestFactory(factory).build();
    }

    public Resultado evaluar(Solicitud solicitud) {
        if (!config.isHabilitado()) throw fallo(DESACTIVADO);
        // Exclusivamente entorno del proceso, nunca una propiedad ni un campo DTO.
        String clave = System.getenv("GROQ_API_KEY");
        if (clave == null || clave.isBlank()) throw fallo(SIN_CREDENCIAL);
        String modelo = config.getModelo();
        if (modelo == null || !modelo.matches("[A-Za-z0-9._/-]{1,100}")) throw fallo(CONFIGURACION_INVALIDA);
        if (solicitud == null || solicitud.contenido() == null || solicitud.contenido().isBlank()
                || solicitud.contenido().length() > 4000
                || (solicitud.contextoExterno() != null && solicitud.contextoExterno().length() > 2000))
            throw fallo(ENTRADA_INVALIDA);

        var entrada = new LinkedHashMap<String, Object>();
        entrada.put("contenido", solicitud.contenido());
        entrada.put("contexto_externo", solicitud.contextoExterno());
        var body = new LinkedHashMap<String, Object>();
        body.put("model", modelo);
        body.put("temperature", 0);
        body.put("messages", List.of(Map.of("role", "system", "content", politica),
                Map.of("role", "user", "content", json.writeValueAsString(entrada))));
        body.put("response_format", Map.of("type", "json_schema", "json_schema",
                Map.of("name", "sea_tour_contextual", "strict", false, "schema", esquema())));
        // Estimación conservadora, no tokenizador exacto. Incluir esquema y framing.
        int estimados = (json.writeValueAsBytes(body).length + 2) / 3 + 160;
        int salida = Math.min(768, config.getTokensPorMinuto() - 100 - estimados);
        if (salida < 256) throw fallo(PRESUPUESTO_INSUFICIENTE);
        body.put("max_completion_tokens", salida);
        byte[] bytes = json.writeValueAsBytes(body);
        long reservaTokens = (bytes.length + 2L) / 3 + 160 + salida;
        var reserva = cuota.reservar(reservaTokens);
        try {
            return cliente.post().uri(ENDPOINT).contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .headers(h -> { h.setBearerAuth(clave.trim()); h.set("User-Agent", "SeaTour-Contextual/1.0"); })
                    .body(bytes).exchange((peticion, respuesta) -> {
                        int status = respuesta.getStatusCode().value();
                        if (status == 429) {
                            Instant hasta = noAntes(respuesta.getHeaders().getFirst("Retry-After"));
                            cuota.bloquear(hasta);
                            throw new FalloContextualGroq(LIMITE_PROVEEDOR, hasta);
                        }
                        if (status == 401 || status == 403) throw fallo(AUTENTICACION_O_PERMISO);
                        if (status < 200 || status >= 300) throw fallo(HTTP_PROVEEDOR);
                        var mime = respuesta.getHeaders().getContentType();
                        if (mime == null || !MediaType.APPLICATION_JSON.isCompatibleWith(mime)) throw fallo(RESPUESTA_INVALIDA);
                        byte[] raw = respuesta.getBody().readNBytes(65537);
                        if (raw.length > 65536) throw fallo(RESPUESTA_INVALIDA);
                        Map<?, ?> data = json.readValue(raw, Map.class);
                        UsoTokens uso = uso(data.get("usage"));
                        cuota.contabilizar(reserva, uso.total());
                        if (!modelo.equals(data.get("model"))) throw fallo(RESPUESTA_INVALIDA);
                        if (!(data.get("choices") instanceof List<?> choices) || choices.size() != 1
                                || !(choices.getFirst() instanceof Map<?, ?> choice)
                                || !"stop".equals(choice.get("finish_reason"))
                                || !(choice.get("message") instanceof Map<?, ?> message)
                                || !(message.get("content") instanceof String content)) throw fallo(RESPUESTA_INVALIDA);
                        return interpretar(json.readValue(content, Map.class), modelo, uso);
                    });
        } catch (FalloContextualGroq error) { throw error; }
        catch (ResourceAccessException error) { throw fallo(RED_O_TIMEOUT); }
        catch (RuntimeException error) { throw fallo(RESPUESTA_INVALIDA); }
        finally { cuota.finalizar(reserva); }
    }

    public String huellaPolitica() { return huellaPolitica; }
    public String versionPolitica() { return VERSION_POLITICA; }

    private Resultado interpretar(Map<?, ?> value, String modelo, UsoTokens uso) {
        if (!value.keySet().equals(CAMPOS)
                || !(value.get("decision_sugerida") instanceof String decision)
                || !(value.get("categoria") instanceof String categoria)
                || !(value.get("explicacion_breve") instanceof String explicacion)
                || !(value.get("revision_humana") instanceof Boolean humana)
                || explicacion.isBlank() || explicacion.codePointCount(0, explicacion.length()) > 350)
            throw fallo(RESPUESTA_INVALIDA);
        Decision d = Decision.valueOf(decision);
        Categoria c = Categoria.valueOf(categoria);
        if (humana != (d != Decision.APROBADO)) throw fallo(RESPUESTA_INVALIDA);
        return new Resultado(d, c, explicacion, humana, modelo, VERSION_POLITICA, huellaPolitica, Instant.now(), uso);
    }

    private static Map<String, Object> esquema() {
        return Map.of("type", "object", "additionalProperties", false,
                "required", List.of("decision_sugerida", "categoria", "explicacion_breve", "revision_humana"),
                "properties", Map.of(
                        "decision_sugerida", Map.of("type", "string", "enum", Arrays.stream(Decision.values()).map(Enum::name).toList()),
                        "categoria", Map.of("type", "string", "enum", Arrays.stream(Categoria.values()).map(Enum::name).toList()),
                        "explicacion_breve", Map.of("type", "string"),
                        "revision_humana", Map.of("type", "boolean")));
    }

    private static Long entero(Object valor) {
        if (valor instanceof Integer n && n >= 0) return n.longValue();
        if (valor instanceof Long n && n >= 0 && n <= 1_000_000) return n;
        return null;
    }
    private static UsoTokens uso(Object valor) {
        if (!(valor instanceof Map<?, ?> m)) return new UsoTokens(null, null, null);
        return new UsoTokens(entero(m.get("prompt_tokens")), entero(m.get("completion_tokens")), entero(m.get("total_tokens")));
    }
    private static Instant noAntes(String valor) {
        try {
            long segundos = Long.parseLong(valor);
            if (segundos >= 0) {
                try { return Instant.now().plusSeconds(Math.max(1, segundos)); }
                catch (DateTimeException | ArithmeticException fueraDeRango) { return Instant.MAX; }
            }
        } catch (RuntimeException ignorado) { /* Intentar fecha HTTP. */ }
        try {
            Instant fecha = ZonedDateTime.parse(valor, DateTimeFormatter.RFC_1123_DATE_TIME).toInstant();
            return fecha.isAfter(Instant.now()) ? fecha : Instant.now().plusSeconds(1);
        } catch (RuntimeException ignorado) { return Instant.now().plusSeconds(61); }
    }
    private static FalloContextualGroq fallo(FalloContextualGroq.Codigo codigo) {
        return new FalloContextualGroq(codigo, null);
    }
}
