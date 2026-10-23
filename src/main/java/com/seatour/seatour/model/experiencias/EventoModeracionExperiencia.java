package com.seatour.seatour.model.experiencias;

import com.seatour.seatour.model.Usuario;
import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "experiencias_eventos_moderacion")
public class EventoModeracionExperiencia {
    public enum Origen { USUARIO, ADMIN, SISTEMA, IA }
    public enum Accion { ABIERTO, DENUNCIA_REGISTRADA, EN_REVISION, CERRADO, REABIERTO, OCULTADO, RESTAURADO, EVIDENCIA_REVELADA }
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "publicacion_id", nullable = false, updatable = false)
    private PublicacionExperiencia publicacion;
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "comentario_id", updatable = false)
    private ComentarioExperiencia comentario;
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "incidente_id", updatable = false)
    private IncidenteExperiencia incidente;
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "evaluacion_ia_id", updatable = false)
    private EvaluacionModeracionIA evaluacionIa;
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "actor_id", updatable = false)
    private Usuario actor;
    @Column(updatable = false)
    private Integer ciclo;
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32, updatable = false)
    private Origen origen;
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32, updatable = false)
    private Accion accion;
    @Enumerated(EnumType.STRING) @Column(length = 32, updatable = false)
    private IncidenteExperiencia.Estado estadoAnterior;
    @Enumerated(EnumType.STRING) @Column(length = 32, updatable = false)
    private IncidenteExperiencia.Estado estadoNuevo;
    @Enumerated(EnumType.STRING) @Column(length = 32, updatable = false)
    private IncidenteExperiencia.Resolucion resolucion;
    @Column(updatable = false)
    private Boolean medidasTomadas;
    @Column(updatable = false)
    private Boolean ocultoAnterior;
    @Column(updatable = false)
    private Boolean ocultoNuevo;
    @Column(length = 1000, updatable = false)
    private String detalle;
    @Column(nullable = false, length = 1000, updatable = false)
    private String evidencia;
    @Column(nullable = false, length = 64, updatable = false)
    private String huellaContenido;
    @Column(nullable = false, updatable = false)
    private long versionContenido;
    @Column(nullable = false, updatable = false)
    private Instant creadaEn;

    protected EventoModeracionExperiencia() {}
    public EventoModeracionExperiencia(PublicacionExperiencia publicacion, ComentarioExperiencia comentario,
            IncidenteExperiencia incidente, Usuario actor, Origen origen, Accion accion,
            IncidenteExperiencia.Estado anterior, String detalle, String evidencia, String huella,
            long versionContenido, Boolean ocultoAnterior, Boolean ocultoNuevo) {
        this(publicacion, comentario, incidente, actor, origen, accion, anterior, detalle, evidencia,
                huella, versionContenido, ocultoAnterior, ocultoNuevo, null);
    }
    public EventoModeracionExperiencia(PublicacionExperiencia publicacion, ComentarioExperiencia comentario,
            IncidenteExperiencia incidente, Usuario actor, Origen origen, Accion accion,
            IncidenteExperiencia.Estado anterior, String detalle, String evidencia, String huella,
            long versionContenido, Boolean ocultoAnterior, Boolean ocultoNuevo, EvaluacionModeracionIA evaluacionIa) {
        this.publicacion = publicacion; this.comentario = comentario; this.incidente = incidente; this.actor = actor;
        this.ciclo = incidente == null ? null : incidente.getCiclo(); this.origen = origen; this.accion = accion;
        estadoAnterior = anterior; estadoNuevo = incidente == null ? null : incidente.getEstado();
        resolucion = incidente == null ? null : incidente.getResolucion();
        medidasTomadas = accion == Accion.CERRADO && incidente != null ? incidente.isMedidasTomadas() : null;
        this.detalle = detalle; this.evidencia = evidencia; huellaContenido = huella;
        this.versionContenido = versionContenido; this.ocultoAnterior = ocultoAnterior; this.ocultoNuevo = ocultoNuevo;
        creadaEn = Instant.now();
        this.evaluacionIa = evaluacionIa;
    }
    public Long getId() { return id; }
    public Usuario getActor() { return actor; }
    public EvaluacionModeracionIA getEvaluacionIa() { return evaluacionIa; }
    public Integer getCiclo() { return ciclo; }
    public Origen getOrigen() { return origen; }
    public Accion getAccion() { return accion; }
    public IncidenteExperiencia.Estado getEstadoAnterior() { return estadoAnterior; }
    public IncidenteExperiencia.Estado getEstadoNuevo() { return estadoNuevo; }
    public IncidenteExperiencia.Resolucion getResolucion() { return resolucion; }
    public Boolean getMedidasTomadas() { return medidasTomadas; }
    public Boolean getOcultoAnterior() { return ocultoAnterior; }
    public Boolean getOcultoNuevo() { return ocultoNuevo; }
    public String getDetalle() { return detalle; }
    public String getEvidencia() { return evidencia; }
    public String getHuellaContenido() { return huellaContenido; }
    public long getVersionContenido() { return versionContenido; }
    public Instant getCreadaEn() { return creadaEn; }
}
