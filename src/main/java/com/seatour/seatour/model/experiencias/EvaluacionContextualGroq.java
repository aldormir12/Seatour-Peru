package com.seatour.seatour.model.experiencias;

import com.seatour.seatour.dto.contextual.ContextualDtos;
import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

/** Cola y resultado contextual; la instantánea inmutable vive en la evaluación inicial. */
@Entity
@Table(name = "experiencias_evaluaciones_contextuales", uniqueConstraints = @UniqueConstraint(
        name = "uk_experiencia_contextual", columnNames = {"evaluacion_id", "modelo", "huella_politica"}))
public class EvaluacionContextualGroq {
    public static final String MOTIVO_BLOQUEO_CONJUNTO = "BLOQUEO_CONJUNTO_TURISMO_APLICADO";
    public static final String MOTIVO_BLOQUEO_CONJUNTO_ANTERIOR = "BLOQUEO_CONJUNTO_AMENAZA_APLICADO";
    public enum Estado { PENDIENTE, EN_PROCESO, COMPLETADA, OBSOLETA, ADMIN_PRIORITARIO, SUSPENDIDA }
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "evaluacion_id", nullable = false, updatable = false)
    private EvaluacionModeracionIA evaluacion;
    @Column(nullable = false, length = 100, updatable = false) private String modelo;
    @Column(nullable = false, length = 100, updatable = false) private String politica;
    @Column(nullable = false, length = 64, updatable = false) private String huellaPolitica;
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32) private Estado estado = Estado.PENDIENTE;
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32)
    private EvaluacionModeracionIA.Decision decisionFinal;
    @Enumerated(EnumType.STRING) @Column(length = 32) private ContextualDtos.Decision decisionContextual;
    @Enumerated(EnumType.STRING) @Column(length = 40) private ContextualDtos.Categoria categoria;
    @Column(length = 350) private String explicacion;
    private Boolean revisionHumana;
    @Column(length = 100) private String modeloRespuesta;
    @Column(nullable = false, updatable = false) private Instant creadaEn = Instant.now();
    private Instant iniciadaEn;
    private Instant ultimaFallaEn;
    private Instant evaluadaEn;
    private Instant finalizadaEn;
    private Instant reintentarEn;
    private Instant venceEn;
    private UUID token;
    @Column(nullable = false) private int intentos;
    @Column(nullable = false) private int fallos;
    private Long tokensEntrada;
    private Long tokensSalida;
    private Long tokensTotal;
    @Column(length = 100) private String ultimoError;
    @Column(nullable = false, length = 100) private String motivo = "SIN_RESULTADO_CONTEXTUAL";
    @Version private long version;

    protected EvaluacionContextualGroq() {}
    public EvaluacionContextualGroq(EvaluacionModeracionIA e, String modelo, String politica, String huella) {
        evaluacion = e; this.modelo = modelo; this.politica = politica; huellaPolitica = huella;
        decisionFinal = e.getDecision();
    }
    public UUID tomar() {
        Instant ahora = Instant.now();
        boolean disponible = estado == Estado.PENDIENTE && (reintentarEn == null || !reintentarEn.isAfter(ahora))
                || estado == Estado.EN_PROCESO && venceEn != null && !venceEn.isAfter(ahora);
        if (!disponible) return null;
        // Una lease perdida cuenta como fallo, pero no como respuesta aprobada.
        if (estado == Estado.EN_PROCESO) fallos++;
        if (fallos >= 3) { terminar(Estado.SUSPENDIDA, "FALLOS_AGOTADOS"); return null; }
        estado = Estado.EN_PROCESO; token = UUID.randomUUID(); venceEn = ahora.plusSeconds(300);
        iniciadaEn = ahora;
        reintentarEn = null; intentos++;
        return token;
    }
    public boolean corresponde(UUID valor) {
        return estado == Estado.EN_PROCESO && token != null && token.equals(valor)
                && venceEn != null && venceEn.isAfter(Instant.now());
    }
    public void terminar(Estado estado, String motivo) {
        this.estado = estado; this.motivo = motivo; token = null; venceEn = null; finalizadaEn = Instant.now();
    }
    public void registrar(ContextualDtos.Resultado r) {
        decisionContextual = r.decisionSugerida(); categoria = r.categoria(); explicacion = r.explicacionBreve();
        revisionHumana = r.revisionHumana(); modeloRespuesta = r.modelo(); evaluadaEn = r.fecha();
        if (r.uso() != null) { tokensEntrada = r.uso().entrada(); tokensSalida = r.uso().salida(); tokensTotal = r.uso().total(); }
    }
    public void completar() {
        if (decisionContextual == null) throw new IllegalStateException("RESULTADO_CONTEXTUAL_AUSENTE");
        decisionFinal = EvaluacionModeracionIA.Decision.valueOf(decisionContextual.name());
        ultimoError = null;
        terminar(Estado.COMPLETADA, "DECISION_CONTEXTUAL_V2");
    }
    /** Evidencia de ejecución conjunta en columnas existentes; no altera ninguna decisión de modelo. */
    public void bloqueoConjuntoAplicado() {
        if (estado != Estado.COMPLETADA || decisionContextual != ContextualDtos.Decision.BLOQUEADO
                || categoria == null || !categoria.esInfraccionGrave())
            throw new IllegalStateException("La evaluación contextual no autoriza una infracción grave");
        motivo = MOTIVO_BLOQUEO_CONJUNTO;
        finalizadaEn = Instant.now();
    }
    public boolean isBloqueoConjuntoAplicado() {
        return MOTIVO_BLOQUEO_CONJUNTO.equals(motivo) || MOTIVO_BLOQUEO_CONJUNTO_ANTERIOR.equals(motivo);
    }
    public Instant getAplicadaEn() { return isBloqueoConjuntoAplicado() ? finalizadaEn : null; }
    public void fallar(String codigo, Instant hasta, boolean temporal, boolean sinSolicitud) {
        ultimoError = codigo; motivo = "CONSERVADA_DECISION_INICIAL";
        ultimaFallaEn = Instant.now();
        if (sinSolicitud) intentos = Math.max(0, intentos - 1);
        boolean cuota = "CUOTA_LOCAL".equals(codigo) || "LIMITE_PROVEEDOR".equals(codigo);
        if (!sinSolicitud && !cuota) fallos++;
        if (!temporal || (!cuota && fallos >= 3)) { terminar(Estado.SUSPENDIDA, "CONSERVADA_DECISION_INICIAL"); return; }
        estado = Estado.PENDIENTE; token = null; venceEn = null;
        Instant minimo = Instant.now().plusSeconds(61);
        // Instant.MAX no cabe en timestamptz: no acortar un Retry-After fuera de rango.
        if (hasta != null && hasta.isAfter(Instant.parse("9999-12-31T23:59:59Z"))) {
            terminar(Estado.SUSPENDIDA, "RETRY_AFTER_REQUIERE_REVISION"); return;
        }
        reintentarEn = hasta != null && hasta.isAfter(minimo) ? hasta : minimo;
    }
    public Long getId() { return id; }
    public EvaluacionModeracionIA getEvaluacion() { return evaluacion; }
    public String getModelo() { return modelo; }
    public String getPolitica() { return politica; }
    public String getHuellaPolitica() { return huellaPolitica; }
    public Estado getEstado() { return estado; }
    public EvaluacionModeracionIA.Decision getDecisionFinal() { return decisionFinal; }
    public ContextualDtos.Decision getDecisionContextual() { return decisionContextual; }
    public ContextualDtos.Categoria getCategoria() { return categoria; }
    public String getExplicacion() { return explicacion; }
    public Boolean getRevisionHumana() { return revisionHumana; }
    public String getModeloRespuesta() { return modeloRespuesta; }
    public Instant getCreadaEn() { return creadaEn; }
    public Instant getEvaluadaEn() { return evaluadaEn; }
    public Instant getReintentarEn() { return reintentarEn; }
    public Instant getUltimaFallaEn() { return ultimaFallaEn; }
    public int getIntentos() { return intentos; }
    public int getFallos() { return fallos; }
    public String getUltimoError() { return ultimoError; }
    public String getMotivo() { return motivo; }
}
