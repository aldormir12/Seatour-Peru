package com.seatour.seatour.dto.music;

import jakarta.validation.constraints.*;

/** Ausente: conservar. Objeto con ambos campos null: retirar. */
public record MusicaPublicacionCambio(@Positive Long cancionId, @Min(0) @Max(86400) Integer inicioSegundo) {
    @AssertTrue(message = "Indica una cancion y su segundo inicial, o retira ambos")
    public boolean isCompleta() { return (cancionId == null) == (inicioSegundo == null); }
}
