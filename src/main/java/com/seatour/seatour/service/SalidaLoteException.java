package com.seatour.seatour.service;

import org.springframework.http.HttpStatus;

/** Error de negocio público; nunca contiene mensajes SQL ni detalles de infraestructura. */
public class SalidaLoteException extends RuntimeException {
    private final HttpStatus estado;
    private final Integer fila;

    public SalidaLoteException(HttpStatus estado, Integer fila, String motivo) {
        super(motivo);
        this.estado = estado;
        this.fila = fila;
    }

    public HttpStatus estado() { return estado; }
    public Integer fila() { return fila; }
}
