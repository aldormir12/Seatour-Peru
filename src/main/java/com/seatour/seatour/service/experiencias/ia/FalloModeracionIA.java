package com.seatour.seatour.service.experiencias.ia;

/** Solo códigos controlados; nunca conserva cuerpos HTTP, cabeceras ni excepciones del transporte. */
public class FalloModeracionIA extends RuntimeException {
    private final boolean reintentable;
    private final long esperaSegundos;
    public FalloModeracionIA(String codigo, boolean reintentable, long esperaSegundos) {
        super(codigo);
        this.reintentable = reintentable;
        this.esperaSegundos = Math.max(0, Math.min(86400, esperaSegundos));
    }
    public boolean reintentable() { return reintentable; }
    public long esperaSegundos() { return esperaSegundos; }
}
