package com.seatour.seatour.dto.music;

public record CancionRespuesta(Long id, String titulo, String artista, String album,
        String clasificacion, long duracionMs, String audioUrl, String portadaUrl) {}
