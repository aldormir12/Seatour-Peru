package com.seatour.seatour.dto.experiencias;

import jakarta.validation.constraints.*;

public record PublicacionCreacion(@NotNull @Positive Long reservaId,
        @NotBlank @Size(max = 1000) String descripcion) {
    public PublicacionCreacion { descripcion = descripcion == null ? null : descripcion.strip(); }
}
