package com.seatour.seatour.dto.experiencias;

import jakarta.validation.constraints.*;

public record PublicacionEdicion(@NotBlank @Size(max = 1000) String descripcion,
        @NotNull @PositiveOrZero Long version) {
    public PublicacionEdicion { descripcion = descripcion == null ? null : descripcion.strip(); }
}
