package com.seatour.seatour.service.contextual;

import java.time.Instant;

/** Solo códigos seguros; nunca conservar respuesta HTTP, credenciales o contenido. */
public final class FalloContextualGroq extends RuntimeException {
    public enum Codigo {
        DESACTIVADO, SIN_CREDENCIAL, CONFIGURACION_INVALIDA, ENTRADA_INVALIDA,
        PRESUPUESTO_INSUFICIENTE, CUOTA_LOCAL, LIMITE_PROVEEDOR,
        AUTENTICACION_O_PERMISO, HTTP_PROVEEDOR, RED_O_TIMEOUT, RESPUESTA_INVALIDA
    }
    private final Codigo codigo;
    private final Instant noAntesDe;
    public FalloContextualGroq(Codigo codigo, Instant noAntesDe) {
        super(codigo.name());
        this.codigo = codigo;
        this.noAntesDe = noAntesDe;
    }
    public Codigo getCodigo() { return codigo; }
    public Instant getNoAntesDe() { return noAntesDe; }
}
