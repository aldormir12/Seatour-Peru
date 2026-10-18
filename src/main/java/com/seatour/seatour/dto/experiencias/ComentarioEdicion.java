package com.seatour.seatour.dto.experiencias;

import jakarta.validation.constraints.*;

public record ComentarioEdicion(
        @NotBlank(message = "Escribe un comentario")
        @Size(max = 500, message = "El comentario no puede superar los 500 caracteres") String texto,
        @NotNull(message = "Indica la versión del comentario") @PositiveOrZero Long version) {
    public ComentarioEdicion { texto = texto == null ? null : texto.strip(); }
}
