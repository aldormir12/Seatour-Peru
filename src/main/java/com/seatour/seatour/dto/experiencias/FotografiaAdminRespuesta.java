package com.seatour.seatour.dto.experiencias;

/** La URL por defecto sirve una vista protegida cuando protegida=true; nunca una URL de revelado. */
public record FotografiaAdminRespuesta(Long id, int posicion, String url, boolean protegida) {}
