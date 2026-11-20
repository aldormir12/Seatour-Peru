package com.seatour.seatour.dto.contextual;

import java.time.Instant;

public final class ContextualDtos {
    private ContextualDtos() {}

    public enum Decision { APROBADO, REVISION, BLOQUEADO }
    public enum Categoria {
        AMENAZA_DIRECTA, ACOSO_GRAVE, INSULTO_PERSONAL_GRAVE, CITA_DENUNCIA, ACOSO, CRITICA_LEGITIMA,
        HUMOR_FIGURADO, INTIMIDACION_AMBIGUA, LEGITIMO, OTRO;

        public boolean esInfraccionGrave() {
            return this == AMENAZA_DIRECTA || this == ACOSO_GRAVE || this == INSULTO_PERSONAL_GRAVE;
        }
    }
    // Contexto proporcionado explícitamente por el llamador, nunca inferido de la BD.
    public record Solicitud(String contenido, String contextoExterno) {}
    public record UsoTokens(Long entrada, Long salida, Long total) {}
    // Contrato interno/API: revisionHumana se deriva en Spring, no se solicita al proveedor.
    // Conservar este campo permite leer resultados históricos sin migración ni reinterpretación.
    public record Resultado(Decision decisionSugerida, Categoria categoria, String explicacionBreve,
                            boolean revisionHumana, String modelo, String versionPolitica,
                            String huellaPolitica, Instant fecha, UsoTokens uso) {}
}
