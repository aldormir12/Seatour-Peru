package com.seatour.seatour.model.music;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "music_canciones", uniqueConstraints = @UniqueConstraint(name = "ux_music_sha256", columnNames = "sha256"))
public class Cancion {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false, length = 64)
    private String sha256;
    @Column(nullable = false, length = 255)
    private String titulo;
    @Column(nullable = false, length = 255)
    private String artista;
    @Column(length = 255)
    private String album;
    @Column(length = 100)
    private String clasificacion;
    @Column(name = "duracion_ms", nullable = false)
    private long duracionMs;
    @Column(nullable = false)
    private long bytes;
    @Column(name = "archivo_portada", length = 68)
    private String archivoPortada;
    @Column(nullable = false)
    private boolean activa = true;
    @Column(name = "importada_en", nullable = false)
    private Instant importadaEn;

    protected Cancion() {}
    public Long getId() { return id; }
    public String getSha256() { return sha256; }
    public String getTitulo() { return titulo; }
    public String getArtista() { return artista; }
    public String getAlbum() { return album; }
    public String getClasificacion() { return clasificacion; }
    public long getDuracionMs() { return duracionMs; }
    public long getBytes() { return bytes; }
    public String getArchivoPortada() { return archivoPortada; }
    public boolean isActiva() { return activa; }
}
