package com.seatour.seatour.dto;

import jakarta.validation.constraints.*;
import java.text.Normalizer;
import java.util.Locale;

public record EmbarcacionSolicitud(
        @NotBlank(message = "El nombre es obligatorio") @Size(max = 255) String nombre,
        @NotBlank(message = "La matrícula es obligatoria") @Size(max = 255) String matricula,
        @NotBlank(message = "El tipo es obligatorio") @Size(max = 255) @Pattern(regexp = "LANCHA|LANCHA_RAPIDA|YATE|CATAMARAN|BOTE_PESCA|EMBARCACION_TURISTICA", message = "Tipo inválido. Valores permitidos: LANCHA, LANCHA_RAPIDA, YATE, CATAMARAN, BOTE_PESCA, EMBARCACION_TURISTICA") String tipo,
        @NotNull(message = "La capacidad es obligatoria") @Min(value = 1, message = "La capacidad debe estar entre 1 y 100 pasajeros") @Max(value = 100, message = "La capacidad debe estar entre 1 y 100 pasajeros") Integer capacidad,
        @NotNull(message = "El estado activo es obligatorio") Boolean activo,
        @NotBlank(message = "La imagen es obligatoria") @Size(max = 2048) String imagenUrl,
        @Size(max = 4, message = "Solo se permiten cuatro imágenes adicionales")
        java.util.List<@NotBlank @Size(max = 2048) String> imagenesAdicionales) {
    // Clientes anteriores omiten la colección: al editar se conserva la existente.
    public EmbarcacionSolicitud(String nombre, String matricula, String tipo, Integer capacidad,
            Boolean activo, String imagenUrl) {
        this(nombre, matricula, tipo, capacidad, activo, imagenUrl, null);
    }
    public EmbarcacionSolicitud {
        nombre = normalizar(nombre);
        matricula = normalizar(matricula);
        if (matricula != null)
            matricula = matricula.toUpperCase(Locale.ROOT);
        matricula = formatearMatricula(matricula);
        tipo = normalizar(tipo);
        imagenUrl = imagenUrl == null ? null : imagenUrl.strip();
    }

    public static String formatearMatricula(String valor) {
        if (valor == null) return null;
        String limpio = normalizar(valor).toUpperCase(Locale.ROOT);
        if (limpio.matches("[A-Z]{2}[0-9]{5}[A-Z]{2}")) {
            return limpio.substring(0, 2) + "-" + limpio.substring(2, 7) + "-" + limpio.substring(7);
        }
        return limpio;
    }

    public static boolean matriculaValida(String valor) {
        return valor != null && valor.matches("[A-Z]{2}-[0-9]{5}-[A-Z]{2}");
    }

    private static String normalizar(String valor) {
        return valor == null ? null
                : CategoriaTourCreacion.limpiarEspacios(
                        Normalizer.normalize(valor, Normalizer.Form.NFC));
    }
}
