package com.seatour.seatour.dto.experiencias;

import jakarta.validation.constraints.*;

public record PublicacionEdicion(@NotBlank @Size(max = 1000) String descripcion,
        @NotNull @PositiveOrZero Long version,
        @jakarta.validation.Valid com.seatour.seatour.dto.music.MusicaPublicacionCambio musica) {
    public PublicacionEdicion(String descripcion, Long version) { this(descripcion, version, null); }
    public PublicacionEdicion { descripcion = descripcion == null ? null : descripcion.strip(); }
}
