package com.seatour.seatour.service.contextual;

import com.seatour.seatour.dto.contextual.ContextualDtos.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.core.JacksonException;

import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;

import static com.seatour.seatour.service.contextual.FalloContextualGroq.Codigo.*;
import static com.seatour.seatour.service.contextual.FalloContextualGroq.Diagnostico.*;

/** Servicio interno opt-in. No publica endpoints, persiste datos ni toma medidas. */
@Service
public class ServicioContextualGroq {
    private static final String ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
    public static final String VERSION_POLITICA = "local-contextual-v3-turismo";
    private static final Set<String> CAMPOS = Set.of("decision_sugerida", "categoria", "explicacion_breve");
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
                            throw new FalloContextualGroq(LIMITE_PROVEEDOR, hasta, HTTP, "status", status, null);
                        }
                        if (status == 401 || status == 403)
                            throw new FalloContextualGroq(AUTENTICACION_O_PERMISO, null, HTTP, "status", status, null);
                        if (status < 200 || status >= 300)
                            throw new FalloContextualGroq(HTTP_PROVEEDOR, null, HTTP, "status", status, null);
                        MediaType mime;
                        try { mime = respuesta.getHeaders().getContentType(); }
                        catch (IllegalArgumentException error) {
                            throw invalida(ESQUEMA_INCOMPATIBLE, "Content-Type", status, error);
                        }
                        if (mime == null || !MediaType.APPLICATION_JSON.isCompatibleWith(mime))
                            throw invalida(ESQUEMA_INCOMPATIBLE, "Content-Type", status, null);
                        byte[] raw = respuesta.getBody().readNBytes(65537);
                        if (raw.length > 65536)
                            throw invalida(RESPUESTA_DEMASIADO_GRANDE, "body", status, null);
                        Map<?, ?> data = objetoJson(raw, "body", status);
                        UsoTokens uso = uso(data.get("usage"));
                        cuota.contabilizar(reserva, uso.total());
                        if (!modelo.equals(data.get("model")))
                            throw invalida(MODELO_INCOMPATIBLE, "model", status, null);
                        if (!(data.get("choices") instanceof List<?> choices) || choices.size() != 1
                                || !(choices.getFirst() instanceof Map<?, ?> choice))
                            throw invalida(ESQUEMA_INCOMPATIBLE, "choices", status, null);
                        if (!"stop".equals(choice.get("finish_reason")))
                            throw invalida(TERMINACION_INCOMPLETA, "choices.finish_reason", status, null);
                        if (!(choice.get("message") instanceof Map<?, ?> message)
                                || !(message.get("content") instanceof String content))
                            throw invalida(ESQUEMA_INCOMPATIBLE, "choices.message.content", status, null);
                        return interpretar(objetoJson(content.getBytes(StandardCharsets.UTF_8),
                                "choices.message.content", status), modelo, uso, status);
                    });
        } catch (FalloContextualGroq error) { throw error; }
        catch (ResourceAccessException error) {
            throw new FalloContextualGroq(RED_O_TIMEOUT, null, TRANSPORTE, "http", null, error);
        }
        catch (RuntimeException error) { throw invalida(EXCEPCION_INTERNA, "cliente", null, error); }
        finally { cuota.finalizar(reserva); }
    }

    public String huellaPolitica() { return huellaPolitica; }
    public String versionPolitica() { return VERSION_POLITICA; }

    private Map<?, ?> objetoJson(byte[] raw, String campo, int status) {
        Object value;
        try { value = json.readValue(raw, Object.class); }
        catch (JacksonException error) { throw invalida(JSON_MALFORMADO, campo, status, error); }
        if (!(value instanceof Map<?, ?> map))
            throw invalida(ESQUEMA_INCOMPATIBLE, campo, status, null);
        return map;
    }

    private Resultado interpretar(Map<?, ?> value, String modelo, UsoTokens uso, int status) {
        // No imprimir nombres desconocidos: también podrían contener datos del usuario.
        for (String campo : new TreeSet<>(CAMPOS)) {
            if (!value.containsKey(campo)) throw invalida(ESQUEMA_INCOMPATIBLE, campo + ".ausente", status, null);
        }
        if (!value.keySet().equals(CAMPOS)) throw invalida(ESQUEMA_INCOMPATIBLE, "campos_adicionales", status, null);
        if (!(value.get("decision_sugerida") instanceof String decision))
            throw invalida(ESQUEMA_INCOMPATIBLE, "decision_sugerida.tipo", status, null);
        if (!(value.get("categoria") instanceof String categoria))
            throw invalida(ESQUEMA_INCOMPATIBLE, "categoria.tipo", status, null);
        if (!(value.get("explicacion_breve") instanceof String explicacion))
            throw invalida(ESQUEMA_INCOMPATIBLE, "explicacion_breve.tipo", status, null);
        if (explicacion.isBlank() || explicacion.codePointCount(0, explicacion.length()) > 350)
            throw invalida(ESQUEMA_INCOMPATIBLE, "explicacion_breve.longitud", status, null);
        Decision d;
        Categoria c;
        try { d = Decision.valueOf(decision); }
        catch (IllegalArgumentException error) { throw invalida(ESQUEMA_INCOMPATIBLE, "decision_sugerida.enum", status, error); }
        try { c = Categoria.valueOf(categoria); }
        catch (IllegalArgumentException error) { throw invalida(ESQUEMA_INCOMPATIBLE, "categoria.enum", status, error); }
        if ((d == Decision.BLOQUEADO) != c.esInfraccionGrave())
            throw invalida(ESQUEMA_INCOMPATIBLE, "decision_categoria.consistencia", status, null);
        // Dato interno derivado solo después de validar la respuesta; nunca una señal del proveedor.
        boolean humana = d != Decision.APROBADO;
        return new Resultado(d, c, explicacion, humana, modelo, VERSION_POLITICA, huellaPolitica, Instant.now(), uso);
    }

    private static Map<String, Object> esquema() {
        return Map.of("type", "object", "additionalProperties", false,
                "required", List.of("decision_sugerida", "categoria", "explicacion_breve"),
                "properties", Map.of(
                        "decision_sugerida", Map.of("type", "string", "enum", Arrays.stream(Decision.values()).map(Enum::name).toList()),
                        "categoria", Map.of("type", "string", "enum", Arrays.stream(Categoria.values()).map(Enum::name).toList()),
                        "explicacion_breve", Map.of("type", "string")));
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
    private static FalloContextualGroq invalida(FalloContextualGroq.Diagnostico diagnostico,
            String campo, Integer status, Throwable causa) {
        return new FalloContextualGroq(RESPUESTA_INVALIDA, null, diagnostico, campo, status, causa);
    }
}
