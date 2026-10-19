package com.seatour.seatour.service.experiencias;

public class LenguajeOfensivoException extends RuntimeException {
    public LenguajeOfensivoException() {
        super("No pudimos publicar tu contenido. Detectamos lenguaje ofensivo; revísalo e inténtalo nuevamente");
    }
}
