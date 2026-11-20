package com.seatour.seatour.dto.experiencias;

/** Contrato público: no expone reserva, correo, pagos ni rutas del disco. */
public record ComentarioRespuesta(Long id, String autorNombre, String texto,
        java.time.Instant creadaEn, java.time.Instant actualizadaEn, long version, Long autorId, Long principalId,
        long totalRespuestas, Long enRespuestaAId, String enRespuestaAAutorNombre,
        com.seatour.seatour.model.experiencias.EstadoPublicacionIA estadoPublicacionIA) {
    public ComentarioRespuesta(Long id, String autorNombre, String texto,
            java.time.Instant creadaEn, java.time.Instant actualizadaEn, long version, Long autorId, Long principalId,
            long totalRespuestas, Long enRespuestaAId, String enRespuestaAAutorNombre) {
        this(id, autorNombre, texto, creadaEn, actualizadaEn, version, autorId, principalId,
                totalRespuestas, enRespuestaAId, enRespuestaAAutorNombre,
                com.seatour.seatour.model.experiencias.EstadoPublicacionIA.PUBLICADO);
    }
    public ComentarioRespuesta(Long id, String autorNombre, String texto,
            java.time.Instant creadaEn, java.time.Instant actualizadaEn, long version, Long autorId, Long principalId,
            long totalRespuestas) {
        this(id, autorNombre, texto, creadaEn, actualizadaEn, version, autorId, principalId, totalRespuestas, null, null);
    }
    public ComentarioRespuesta(Long id, String autorNombre, String texto,
            java.time.Instant creadaEn, java.time.Instant actualizadaEn, long version, Long autorId, Long principalId) {
        this(id, autorNombre, texto, creadaEn, actualizadaEn, version, autorId, principalId, 0);
    }
    public ComentarioRespuesta(Long id, String autorNombre, String texto,
            java.time.Instant creadaEn, java.time.Instant actualizadaEn, long version, Long autorId) {
        this(id, autorNombre, texto, creadaEn, actualizadaEn, version, autorId, null);
    }
    public ComentarioRespuesta(Long id, String autorNombre, String texto,
            java.time.Instant creadaEn, java.time.Instant actualizadaEn, long version) {
        this(id, autorNombre, texto, creadaEn, actualizadaEn, version, null);
    }
}
