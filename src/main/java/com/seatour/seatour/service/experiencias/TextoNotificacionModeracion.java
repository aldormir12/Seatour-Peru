package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.model.experiencias.*;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Presentación del aviso; no evalúa contenido ni modifica decisiones. */
final class TextoNotificacionModeracion {
    private TextoNotificacionModeracion() {}

    static String mensajeRetiro(PublicacionExperiencia p, ComentarioExperiencia c, String motivo) {
        return mensaje(p, c, false, motivo).replace("El equipo ADMIN ha decidido ocultar tu ",
                "El equipo de SeaTour ha decidido retirar tu ");
    }

    static String mensaje(PublicacionExperiencia p, ComentarioExperiencia c, boolean automatica, String motivo) {
        String tipo = c == null ? "publicación" : c.getPrincipal() == null ? "comentario" : "respuesta";
        String texto = c == null ? p.getDescripcion() : c.getTexto();
        String fragmento = automatica ? "" : fragmentoSeguro(texto);
        var salida = p.getReserva().getSalida();
        var tour = salida == null ? null : salida.getTour();
        String nombre = tour == null ? "" : breve(tour.getNombre(), 70);
        String contexto = nombre.isBlank() ? " en Experiencias" : " sobre el tour «" + nombre + "»";
        return (automatica ? "La moderación automática ha bloqueado y ocultado tu "
                : "El equipo ADMIN ha decidido ocultar tu ") + tipo + contexto
                + (fragmento.isEmpty() ? "."
                    : ": «" + fragmento + "». No mostramos el resto del contenido.")
                + " Motivo: " + motivoSeguro(motivo, automatica);
    }

    private static String fragmentoSeguro(String texto) {
        String limpio = breve(texto, 100);
        // Solo frases neutrales conocidas, nunca una ventana arbitraria del texto sancionado.
        // La lista limita lo que se reproduce en el aviso; no es una regla de moderación.
        for (String frase : List.of("El recorrido estuvo muy bonito", "La atención podría mejorar",
                "No recomiendo este tour", "Me gustó el recorrido", "El tour empezó tarde",
                "La experiencia fue agradable")) {
            if (limpio.equalsIgnoreCase(frase)) return limpio;
            if (limpio.length() > frase.length() && limpio.regionMatches(true, 0, frase, 0, frase.length())
                    && " ,.;:!?".indexOf(limpio.charAt(frase.length())) >= 0)
                return limpio.substring(0, frase.length()) + "…";
        }
        return "";
    }

    private static String motivoSeguro(String motivo, boolean automatica) {
        // Los motivos IA proceden de etiquetas internas, no del texto ni de la explicación del modelo.
        if (automatica) return breve(motivo, 300) + ".";
        String limpio = breve(motivo, 1000).toLowerCase(Locale.ROOT).replaceAll("[.!]+$", "");
        var motivos = Map.ofEntries(
                Map.entry("ocultación temporal por denuncia de usuario",
                        "Contenido denunciado por un usuario y pendiente de revisión. Todavía no se ha confirmado una infracción."),
                Map.entry("spam", "Publicidad o mensajes repetitivos no permitidos."),
                Map.entry("publicidad no permitida", "Publicidad no permitida en la comunidad."),
                Map.entry("contenido fuera de tema", "Contenido ajeno a la experiencia o al tema de la conversación."),
                Map.entry("lenguaje ofensivo", "Lenguaje ofensivo dirigido a otros miembros."),
                Map.entry("amenazas", "Amenazas dirigidas a otra persona."),
                Map.entry("acoso", "Acoso a otros miembros de la comunidad."),
                Map.entry("lenguaje de odio", "Lenguaje de odio."),
                Map.entry("violencia", "Contenido violento no permitido."),
                Map.entry("contenido sexual", "Contenido sexual no permitido."),
                Map.entry("fraude", "Contenido fraudulento."),
                Map.entry("insultos personales", "Insultos personales."),
                Map.entry("datos personales", "Exposición de datos personales."));
        if (motivos.containsKey(limpio)) return motivos.get(limpio);
        if (limpio.startsWith("se confirma la infracción por amenazas explícitas de violencia física dirigidas a otra persona"))
            return "Amenazas explícitas de violencia física dirigidas a otra persona.";
        // Una nota libre puede citar la amenaza o incluir datos privados: no publicarla al autor.
        return "La administración registró un incumplimiento de las normas de la comunidad; "
                + "el detalle del motivo se conserva para revisión administrativa.";
    }

    private static String breve(String texto, int limite) {
        if (texto == null) return "";
        String limpio = texto.replaceAll("[\\p{Cc}\\p{Cf}]", " ").replaceAll("[\\s\\p{Z}]+", " ").strip();
        return limpio.codePointCount(0, limpio.length()) <= limite ? limpio
                : limpio.substring(0, limpio.offsetByCodePoints(0, limite - 1)) + "…";
    }
}
