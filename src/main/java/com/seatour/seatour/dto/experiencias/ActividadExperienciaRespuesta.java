package com.seatour.seatour.dto.experiencias;

import java.time.Instant;

/** Actividad privada del usuario autenticado; un destino null no autoriza abrir contenido moderado. */
public record ActividadExperienciaRespuesta(Long id, String tipo, Instant fecha, Long publicacionId, String extracto) {
    public record Pagina(java.util.List<ActividadExperienciaRespuesta> elementos, int pagina, int tamanio,
            boolean haySiguiente) {}
}
