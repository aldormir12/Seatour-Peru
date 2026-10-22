package com.seatour.seatour.model.experiencias;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "experiencias_incidentes")
public class IncidenteExperiencia {
    public enum Estado { ABIERTO, EN_REVISION, CERRADO }
    public enum Resolucion { INFRACCION_CONFIRMADA, SIN_INFRACCION, CONTENIDO_ELIMINADO }
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "publicacion_id", nullable = false, updatable = false)
    private PublicacionExperiencia publicacion;
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "comentario_id", updatable = false)
    private ComentarioExperiencia comentario;
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32)
    private Estado estado = Estado.ABIERTO;
    @Column(nullable = false)
    private int ciclo = 1;
    @Enumerated(EnumType.STRING) @Column(length = 32)
    private Resolucion resolucion;
    @Column(length = 64)
    private String huellaRevisada;
    private Long versionRevisada;
    @Column(nullable = false)
    private boolean medidasTomadas;
    @Column(nullable = false, updatable = false)
    private Instant creadaEn;
    @Column(nullable = false)
    private Instant actualizadaEn;
    private Instant cerradaEn;
    @Version private long version;

    protected IncidenteExperiencia() {}
    public IncidenteExperiencia(PublicacionExperiencia publicacion, ComentarioExperiencia comentario) {
        this.publicacion = publicacion;
        this.comentario = comentario;
        creadaEn = actualizadaEn = Instant.now();
    }
    public void revisar() { estado = Estado.EN_REVISION; actualizadaEn = Instant.now(); }
    public void registrarDenuncia() { actualizadaEn = Instant.now(); }
    public void cerrar(Resolucion resolucion, String huella, long versionContenido, boolean medidas) {
        estado = Estado.CERRADO; this.resolucion = resolucion; huellaRevisada = huella;
        versionRevisada = versionContenido; medidasTomadas = medidas;
        cerradaEn = actualizadaEn = Instant.now();
    }
    public void reabrir() {
        estado = Estado.ABIERTO; ciclo++; resolucion = null; huellaRevisada = null;
        versionRevisada = null; medidasTomadas = false; cerradaEn = null; actualizadaEn = Instant.now();
    }
    public Long getId() { return id; }
    public PublicacionExperiencia getPublicacion() { return publicacion; }
    public ComentarioExperiencia getComentario() { return comentario; }
    public Estado getEstado() { return estado; }
    public int getCiclo() { return ciclo; }
    public Resolucion getResolucion() { return resolucion; }
    public String getHuellaRevisada() { return huellaRevisada; }
    public Long getVersionRevisada() { return versionRevisada; }
    public boolean isMedidasTomadas() { return medidasTomadas; }
    public Instant getCreadaEn() { return creadaEn; }
    public Instant getActualizadaEn() { return actualizadaEn; }
    public Instant getCerradaEn() { return cerradaEn; }
    public long getVersion() { return version; }
}
