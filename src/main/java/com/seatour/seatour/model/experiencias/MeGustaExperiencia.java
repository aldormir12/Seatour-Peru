package com.seatour.seatour.model.experiencias;

import com.seatour.seatour.model.Usuario;
import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "experiencias_me_gusta", uniqueConstraints =
    @UniqueConstraint(name = "uk_experiencia_me_gusta", columnNames = {"publicacion_id", "usuario_id"}))
public class MeGustaExperiencia {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "publicacion_id", nullable = false, updatable = false)
    private PublicacionExperiencia publicacion;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "usuario_id", nullable = false, updatable = false)
    private Usuario usuario;
    @Column(nullable = false, updatable = false)
    private Instant creadaEn;

    protected MeGustaExperiencia() {}
    public MeGustaExperiencia(PublicacionExperiencia publicacion, Usuario usuario) {
        this.publicacion = java.util.Objects.requireNonNull(publicacion);
        this.usuario = java.util.Objects.requireNonNull(usuario);
        creadaEn = Instant.now();
    }
    public Long getId() { return id; }
    public PublicacionExperiencia getPublicacion() { return publicacion; }
    public Usuario getUsuario() { return usuario; }
    public Instant getCreadaEn() { return creadaEn; }
}
