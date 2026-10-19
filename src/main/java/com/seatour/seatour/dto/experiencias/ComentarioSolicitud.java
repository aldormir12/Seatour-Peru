package com.seatour.seatour.dto.experiencias;

import jakarta.validation.constraints.*;

public record ComentarioSolicitud(
        @NotBlank(message = "Escribe un comentario")
        @Size(max = 500, message = "El comentario no puede superar los 500 caracteres") String texto, @Positive Long principalId) {
    public ComentarioSolicitud(String texto) { this(texto, null); }
    public ComentarioSolicitud { texto = texto == null ? null : texto.strip(); }
}
