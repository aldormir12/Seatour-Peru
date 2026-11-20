package com.seatour.seatour.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.util.List;

public final class AvisoMeteorologico {
    private AvisoMeteorologico() {}

    public record Solicitud(@NotNull @Positive Long administradorResponsableId) {}
    public record Persona(Long id, String nombre, String rol) {}
    public record Destinatarios(List<Persona> administradores, Persona operador) {}
    public record Resultado(EvaluacionMeteorologicaRespuesta evaluacion, String estadoAvisos,
            int nuevos, int existentes, List<Persona> destinatarios, String mensaje) {}
}
