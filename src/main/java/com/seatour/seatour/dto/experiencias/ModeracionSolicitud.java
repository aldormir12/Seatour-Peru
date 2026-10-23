package com.seatour.seatour.dto.experiencias;
import jakarta.validation.constraints.*;
public record ModeracionSolicitud(@NotNull Boolean oculto, @NotNull @PositiveOrZero Long version,
        @Size(max = 1000) String motivo) {}
