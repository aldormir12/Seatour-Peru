package com.seatour.seatour.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.util.List;

public record SalidaProgramadaLote(
        @NotNull(message = "El tour es obligatorio")
        @Positive(message = "El ID del tour debe ser positivo") Long tourId,
        boolean esDemo,
        @NotEmpty(message = "Incluye al menos una salida")
        @Size(max = 100, message = "Puedes programar hasta 100 salidas por solicitud")
        List<@NotNull(message = "Los datos de la fila son obligatorios") @Valid Fila> salidas) {

    public record Fila(
            @NotBlank(message = "La fecha de salida es obligatoria") String fecha,
            @NotBlank(message = "La hora de salida es obligatoria") String horaSalida,
            @NotNull(message = "La embarcación es obligatoria")
            @Positive(message = "El ID de la embarcación debe ser positivo") Long embarcacionId,
            @NotNull(message = "El operador responsable es obligatorio")
            @Positive(message = "El ID del operador debe ser positivo") Long operadorId) {}

    public record Resultado(List<Long> ids, boolean esDemo) {}

    /** fila es la posición original, comenzando en 1; null indica un error del lote. */
    public record ErrorFila(Integer fila, String motivo) {}
    public record ErrorRespuesta(String mensaje, List<ErrorFila> errores) {}
}
