package com.seatour.seatour.model.experiencias;

import jakarta.persistence.*;
import jakarta.validation.constraints.*;

@Entity
@Table(name = "experiencias_fotografias", uniqueConstraints =
    @UniqueConstraint(name = "uk_experiencia_foto_posicion", columnNames = {"publicacion_id", "posicion"}))
public class FotografiaExperiencia {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "publicacion_id", nullable = false, updatable = false)
    private PublicacionExperiencia publicacion;
    @NotBlank @Size(max = 255)
    @Column(nullable = false, length = 255, unique = true)
    private String archivo;
    @Min(1) @Max(5)
    @Column(nullable = false)
    private int posicion;

    protected FotografiaExperiencia() {}
    public FotografiaExperiencia(PublicacionExperiencia publicacion, String archivo, int posicion) {
        this.publicacion = java.util.Objects.requireNonNull(publicacion);
        if (archivo == null || !archivo.matches("[a-f0-9-]{36}\\.(jpg|png|webp)"))
            throw new IllegalArgumentException("El archivo debe ser un nombre generado por el almacenamiento");
        if (posicion < 1 || posicion > 5) throw new IllegalArgumentException("La posición debe estar entre 1 y 5");
        this.archivo = archivo;
        this.posicion = posicion;
    }
    public Long getId() { return id; }
    public PublicacionExperiencia getPublicacion() { return publicacion; }
    public String getArchivo() { return archivo; }
    public int getPosicion() { return posicion; }
}
