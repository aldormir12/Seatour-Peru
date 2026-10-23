package com.seatour.seatour.model.experiencias;

import com.seatour.seatour.model.Usuario;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;
import java.time.Instant;

@Entity
@Table(name = "experiencias_comentarios")
public class ComentarioExperiencia {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "publicacion_id", nullable = false, updatable = false)
    private PublicacionExperiencia publicacion;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "autor_id", nullable = false, updatable = false)
    private Usuario autor;
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "principal_id", updatable = false)
    private ComentarioExperiencia principal;
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "en_respuesta_a_id", updatable = false,
            foreignKey = @ForeignKey(name = "fk_experiencia_comentario_respuesta_a"))
    private ComentarioExperiencia enRespuestaA;
    @NotBlank @Size(max = 500)
    @Column(nullable = false, length = 500)
    private String texto;
    @Column(nullable = false, updatable = false)
    private Instant creadaEn;
    @Column(nullable = false)
    private Instant actualizadaEn;
    private Instant eliminadaEn;
    @Column(nullable = false)
    private boolean oculto;
    @org.hibernate.annotations.OptimisticLock(excluded = true)
    @Column(name = "aviso_pendiente", nullable = false) private boolean avisoPendiente;
    @org.hibernate.annotations.OptimisticLock(excluded = true)
    @Enumerated(EnumType.STRING) @Column(name = "estado_publicacion_ia", nullable = false, length = 32)
    private EstadoPublicacionIA estadoPublicacionIA = EstadoPublicacionIA.PUBLICADO;
    @Version
    private long version;

    protected ComentarioExperiencia() {}
    public ComentarioExperiencia(PublicacionExperiencia publicacion, Usuario autor, String texto) {
        this.publicacion = java.util.Objects.requireNonNull(publicacion);
        this.autor = java.util.Objects.requireNonNull(autor);
        editar(texto);
        creadaEn = actualizadaEn;
    }
    public ComentarioExperiencia(PublicacionExperiencia publicacion, Usuario autor, String texto, ComentarioExperiencia principal) {
        this(publicacion, autor, texto, principal, null);
    }
    public ComentarioExperiencia(PublicacionExperiencia publicacion, Usuario autor, String texto,
            ComentarioExperiencia principal, ComentarioExperiencia enRespuestaA) {
        this(publicacion, autor, texto);
        if (principal != null && (principal.getPrincipal() != null || !principal.getPublicacion().getId().equals(publicacion.getId())))
            throw new IllegalArgumentException("Solo se permite responder a un comentario principal de la misma publicacion");
        this.principal = principal;
        if (enRespuestaA != null && (principal == null
                || !enRespuestaA.getPublicacion().getId().equals(publicacion.getId())
                || !(enRespuestaA.getPrincipal() == null ? enRespuestaA.getId() : enRespuestaA.getPrincipal().getId())
                        .equals(principal.getId())))
            throw new IllegalArgumentException("La intervención respondida debe pertenecer al mismo hilo");
        this.enRespuestaA = enRespuestaA;
    }
    public ComentarioExperiencia getPrincipal() { return principal; }
    public ComentarioExperiencia getEnRespuestaA() { return enRespuestaA; }
    public void editar(String texto) {
        if (texto == null || texto.isBlank() || texto.strip().length() > 500)
            throw new IllegalArgumentException("El comentario es obligatorio y admite hasta 500 caracteres");
        this.texto = texto.strip();
        actualizadaEn = Instant.now();
    }
    public void eliminar() {
        if (eliminadaEn == null) eliminadaEn = actualizadaEn = Instant.now();
    }
    /** Solo tras acreditar un retiro ADMIN en la auditoría del incidente. */
    public void corregirRetiroAdministrativo() {
        eliminadaEn = null; actualizadaEn = Instant.now();
    }
    public void cambiarVisibilidad(boolean oculto) {
        this.oculto = oculto;
        actualizadaEn = Instant.now();
    }
    public Long getId() { return id; }
    public void iniciarModeracionPreventiva(boolean habilitada) {
        avisoPendiente = habilitada;
        if (habilitada) estadoPublicacionIA = EstadoPublicacionIA.PENDIENTE_OPENAI;
    }
    public void reevaluarPreventivamente(boolean habilitada) {
        if (habilitada || isRetenidaIA())
            estadoPublicacionIA = habilitada ? EstadoPublicacionIA.PENDIENTE_OPENAI : EstadoPublicacionIA.REVISION_ADMIN;
    }
    public void estadoPreventivo(EstadoPublicacionIA estado) { estadoPublicacionIA = java.util.Objects.requireNonNull(estado); }
    public EstadoPublicacionIA getEstadoPublicacionIA() { return estadoPublicacionIA; }
    public boolean isRetenidaIA() { return estadoPublicacionIA != EstadoPublicacionIA.PUBLICADO; }
    public void avisoEmitido() { avisoPendiente = false; }
    public PublicacionExperiencia getPublicacion() { return publicacion; }
    public Usuario getAutor() { return autor; }
    public String getTexto() { return texto; }
    public Instant getCreadaEn() { return creadaEn; }
    public Instant getActualizadaEn() { return actualizadaEn; }
    public Instant getEliminadaEn() { return eliminadaEn; }
    public boolean isOculto() { return oculto; }
    public long getVersion() { return version; }
}
