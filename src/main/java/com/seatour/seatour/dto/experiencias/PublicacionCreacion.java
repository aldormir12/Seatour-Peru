package com.seatour.seatour.dto.experiencias;

import jakarta.validation.constraints.*;

public record PublicacionCreacion(@NotNull @Positive Long reservaId,
        @NotBlank @Size(max = 1000) String descripcion,
        @jakarta.validation.Valid com.seatour.seatour.dto.music.MusicaPublicacionCambio musica) {
    public PublicacionCreacion(Long reservaId, String descripcion) { this(reservaId, descripcion, null); }
    public PublicacionCreacion { descripcion = descripcion == null ? null : descripcion.strip(); }
}
