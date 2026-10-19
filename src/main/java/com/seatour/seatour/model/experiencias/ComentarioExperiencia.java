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
        this(publicacion, autor, texto);
        if (principal != null && (principal.getPrincipal() != null || !principal.getPublicacion().getId().equals(publicacion.getId())))
            throw new IllegalArgumentException("Solo se permite responder a un comentario principal de la misma publicacion");
        this.principal = principal;
    }
    public ComentarioExperiencia getPrincipal() { return principal; }
    public void editar(String texto) {
        if (texto == null || texto.isBlank() || texto.strip().length() > 500)
            throw new IllegalArgumentException("El comentario es obligatorio y admite hasta 500 caracteres");
        this.texto = texto.strip();
        actualizadaEn = Instant.now();
    }
    public void eliminar() {
        if (eliminadaEn == null) eliminadaEn = actualizadaEn = Instant.now();
    }
    public void cambiarVisibilidad(boolean oculto) {
        this.oculto = oculto;
        actualizadaEn = Instant.now();
    }
    public Long getId() { return id; }
    public PublicacionExperiencia getPublicacion() { return publicacion; }
    public Usuario getAutor() { return autor; }
    public String getTexto() { return texto; }
    public Instant getCreadaEn() { return creadaEn; }
    public Instant getActualizadaEn() { return actualizadaEn; }
    public Instant getEliminadaEn() { return eliminadaEn; }
    public boolean isOculto() { return oculto; }
    public long getVersion() { return version; }
}
