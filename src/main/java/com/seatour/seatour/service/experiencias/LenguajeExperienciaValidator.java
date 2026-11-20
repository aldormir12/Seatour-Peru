package com.seatour.seatour.service.experiencias;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

@Component
public class LenguajeExperienciaValidator {
    private static final String INICIO_PALABRA = "(?<![\\p{L}\\p{N}])";
    private static final String FIN_PALABRA = "(?![\\p{L}\\p{N}])";
    private static final String ESPACIO = "[\\s\\p{Z}]+";
    // Puntuacion solo dentro de terminos catalogados; nunca une palabras con espacios.
    private static final String INTERCALADO = "[^\\p{L}\\p{N}\\s\\p{Z}]{0,3}";
    private final List<Pattern> expresiones;

    public LenguajeExperienciaValidator() {
        var terminos = new ArrayList<String>();
        var personales = new ArrayList<String>();
        var singular = new ArrayList<String>();
        var plural = new ArrayList<String>();
        var recurso = new ClassPathResource("experiencias/lenguaje-ofensivo.txt");
        try (var lector = new BufferedReader(new InputStreamReader(recurso.getInputStream(), StandardCharsets.UTF_8))) {
            String seccion = "[terminos]";
            for (String linea; (linea = lector.readLine()) != null;) {
                linea = linea.strip();
                if (linea.isEmpty() || linea.startsWith("#")) continue;
                if (linea.startsWith("[")) { seccion = linea; continue; }
                String termino = normalizar(linea);
                switch (seccion) {
                    case "[terminos]" -> terminos.add(termino);
                    case "[personales]" -> personales.add(termino);
                    case "[personas-singular]" -> singular.add(termino);
                    case "[personas-plural]" -> plural.add(termino);
                    default -> throw new IllegalStateException("Seccion desconocida en el catalogo de lenguaje");
                }
            }
        } catch (IOException error) {
            throw new IllegalStateException("No se pudo cargar el catalogo de lenguaje de Experiencias", error);
        }
        var patrones = new ArrayList<Pattern>();
        terminos.stream().distinct().forEach(termino -> patrones.add(Pattern.compile(
                INICIO_PALABRA + evasion(termino) + FIN_PALABRA)));

        // Sujeto personal al comienzo de una oracion: no coincide con
        // "la atencion de los operadores es un asco" ni "el servicio es una basura".
        String sujeto = "(?:eres|sois|tu" + ESPACIO + "eres|vos" + ESPACIO + "sos|ustedes" + ESPACIO + "son"
                + "|vosotr[oa]s" + ESPACIO + "sois"
                + "|(?:(?:el|la|ese|esa|este|esta|mi|tu)" + ESPACIO + ")?" + alternativas(singular) + ESPACIO + "es"
                + "|(?:(?:los|las|esos|esas|estos|estas|mis|tus)" + ESPACIO + ")?" + alternativas(plural) + ESPACIO + "son)";
        String inicio = "(?:^|[.!?;:\\n\\r])\\h*[¡¿\"“‘(]*\\h*(?:(?:yo" + ESPACIO + ")?creo" + ESPACIO + "que" + ESPACIO + ")?";
        personales.stream().distinct().forEach(termino -> patrones.add(Pattern.compile(
                inicio + sujeto + ESPACIO + "(?:(?:un|una|unos|unas)" + ESPACIO + ")?"
                        + "(?:(?:complet[oa]s?|verdader[oa]s?)" + ESPACIO + ")?"
                        + evasion(termino) + FIN_PALABRA)));
        expresiones = List.copyOf(patrones);
    }

    public void validar(String texto) {
        if (texto == null || texto.isBlank()) return;
        String comparable = normalizar(texto);
        if (expresiones.stream().anyMatch(expresion -> expresion.matcher(comparable).find())) {
            throw new LenguajeOfensivoException();
        }
    }

    private static String alternativas(List<String> terminos) {
        return terminos.stream().distinct().map(Pattern::quote).collect(Collectors.joining("|", "(?:", ")"));
    }

    private static String evasion(String termino) {
        return Arrays.stream(termino.split("[\\s\\p{Z}]+"))
                .map(palabra -> palabra.codePoints().mapToObj(letra -> switch (letra) {
                    case 'a' -> "[a4]+";
                    case 'e' -> "[e3]+";
                    case 'i' -> "[i1]+";
                    case 'l' -> "[l1]+";
                    case 'g' -> "[g9]+";
                    case 'o' -> "[o0]+";
                    case 's' -> "[s5]+";
                    case 't' -> "[t7]+";
                    case 'b' -> "[b8]+";
                    default -> Pattern.quote(new String(Character.toChars(letra))) + "+";
                }).collect(Collectors.joining(INTERCALADO)))
                .collect(Collectors.joining("[\\s\\p{Z}\\p{P}]+"));
    }

    private static String normalizar(String texto) {
        return Normalizer.normalize(texto, Normalizer.Form.NFKD).toLowerCase(Locale.ROOT)
                .replaceAll("[\\p{M}\\p{Cf}]", "").strip();
    }
}
