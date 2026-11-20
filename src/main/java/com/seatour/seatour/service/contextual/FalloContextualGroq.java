package com.seatour.seatour.service.contextual;

import java.time.Instant;
import com.seatour.seatour.dto.contextual.ContextualDtos.Decision;

/** Solo códigos seguros; nunca conservar respuesta HTTP, credenciales o contenido. */
public final class FalloContextualGroq extends RuntimeException {
    public enum Codigo {
        DESACTIVADO, SIN_CREDENCIAL, CONFIGURACION_INVALIDA, ENTRADA_INVALIDA,
        PRESUPUESTO_INSUFICIENTE, CUOTA_LOCAL, LIMITE_PROVEEDOR,
        AUTENTICACION_O_PERMISO, HTTP_PROVEEDOR, RED_O_TIMEOUT, RESPUESTA_INVALIDA
    }
    /** Diagnóstico exclusivo de logs; Codigo sigue gobernando persistencia y reintentos. */
    public enum Diagnostico {
        OPERATIVO, HTTP, TRANSPORTE, JSON_MALFORMADO, ESQUEMA_INCOMPATIBLE,
        MODELO_INCOMPATIBLE, TERMINACION_INCOMPLETA, RESPUESTA_DEMASIADO_GRANDE,
        EXCEPCION_INTERNA
    }
    private final Codigo codigo;
    private final Instant noAntesDe;
    private final Diagnostico diagnostico;
    private final String campo;
    private final Integer statusHttp;
    private final String causaTecnica;
    private final Decision decisionSugerida;
    private final Boolean revisionHumana;
    public FalloContextualGroq(Codigo codigo, Instant noAntesDe) {
        this(codigo, noAntesDe, Diagnostico.OPERATIVO, "ninguno", null, null);
    }
    // Los campos y diagnósticos son constantes del código, nunca valores de la respuesta.
    FalloContextualGroq(Codigo codigo, Instant noAntesDe, Diagnostico diagnostico,
            String campo, Integer statusHttp, Throwable causa) {
        this(codigo, noAntesDe, diagnostico, campo, statusHttp, causa, null, null);
    }
    FalloContextualGroq(Codigo codigo, Instant noAntesDe, Diagnostico diagnostico,
            String campo, Integer statusHttp, Throwable causa, Decision decisionSugerida, Boolean revisionHumana) {
        super(codigo.name());
        this.codigo = codigo;
        this.noAntesDe = noAntesDe;
        this.diagnostico = diagnostico;
        this.campo = campo;
        this.statusHttp = statusHttp;
        this.causaTecnica = causaTecnica(causa);
        this.decisionSugerida = decisionSugerida;
        this.revisionHumana = revisionHumana;
    }
    public Codigo getCodigo() { return codigo; }
    public Instant getNoAntesDe() { return noAntesDe; }
    public Diagnostico getDiagnostico() { return diagnostico; }
    public String getCampo() { return campo; }
    public Integer getStatusHttp() { return statusHttp; }
    public String getCausaTecnica() { return causaTecnica; }
    public Decision getDecisionSugerida() { return decisionSugerida; }
    public Boolean getRevisionHumana() { return revisionHumana; }
    static String causaTecnica(Throwable error) {
        if (error == null) return "ninguna";
        // Solo tipos, sin mensajes, stack traces, URLs, fragmentos JSON ni datos del usuario.
        Throwable raiz = error;
        for (int i = 0; i < 8 && raiz.getCause() != null && raiz.getCause() != raiz; i++) raiz = raiz.getCause();
        return error.getClass().getName() + ":" + raiz.getClass().getName();
    }
}
