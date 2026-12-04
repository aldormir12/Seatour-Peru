package com.seatour.seatour.dto.music;

public record MusicaPublicacionRespuesta(Long cancionId, String titulo, String artista,
        long duracionMs, int inicioSegundo, String audioUrl) {}
