package com.seatour.seatour.dto.experiencias;

/** Contrato público: no expone reserva, correo, pagos ni rutas del disco. */
public record FotografiaRespuesta(Long id, int posicion, String url) {}
