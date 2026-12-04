package com.seatour.seatour.dto.experiencias;

/** Contrato público: no expone reserva, correo, pagos ni rutas del disco. */
public record PublicacionRespuesta(Long id, String autorNombre, Long tourId, String tourNombre,
        String descripcion, java.time.Instant creadaEn, java.time.Instant actualizadaEn,
        java.util.List<FotografiaRespuesta> fotografias, long meGusta, long comentarios, long version, Long autorId,
        String zonaMaritima, boolean meGustaUsuario,
        com.seatour.seatour.model.experiencias.EstadoPublicacionIA estadoPublicacionIA,
        com.seatour.seatour.dto.music.MusicaPublicacionRespuesta musica) {
    public PublicacionRespuesta(Long id, String autorNombre, Long tourId, String tourNombre,
            String descripcion, java.time.Instant creadaEn, java.time.Instant actualizadaEn,
            java.util.List<FotografiaRespuesta> fotografias, long meGusta, long comentarios, long version,
            Long autorId, String zonaMaritima, boolean meGustaUsuario,
            com.seatour.seatour.model.experiencias.EstadoPublicacionIA estadoPublicacionIA) {
        this(id, autorNombre, tourId, tourNombre, descripcion, creadaEn, actualizadaEn, fotografias,
                meGusta, comentarios, version, autorId, zonaMaritima, meGustaUsuario, estadoPublicacionIA, null);
    }
    public PublicacionRespuesta(Long id, String autorNombre, Long tourId, String tourNombre,
            String descripcion, java.time.Instant creadaEn, java.time.Instant actualizadaEn,
            java.util.List<FotografiaRespuesta> fotografias, long meGusta, long comentarios, long version,
            Long autorId, String zonaMaritima, boolean meGustaUsuario) {
        this(id, autorNombre, tourId, tourNombre, descripcion, creadaEn, actualizadaEn, fotografias,
                meGusta, comentarios, version, autorId, zonaMaritima, meGustaUsuario,
                com.seatour.seatour.model.experiencias.EstadoPublicacionIA.PUBLICADO);
    }
    public PublicacionRespuesta(Long id, String autorNombre, Long tourId, String tourNombre,
            String descripcion, java.time.Instant creadaEn, java.time.Instant actualizadaEn,
            java.util.List<FotografiaRespuesta> fotografias, long meGusta, long comentarios, long version) {
        this(id, autorNombre, tourId, tourNombre, descripcion, creadaEn, actualizadaEn,
                fotografias, meGusta, comentarios, version, null, null, false);
    }
}
