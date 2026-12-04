package com.seatour.seatour.model.experiencias;

import com.seatour.seatour.model.Reserva;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;
import java.time.Instant;

@Entity
@Table(name = "experiencias_publicaciones")
public class PublicacionExperiencia {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "reserva_id", nullable = false, updatable = false)
    private Reserva reserva;
    @NotBlank @Size(max = 1000)
    @Column(nullable = false, length = 1000)
    private String descripcion;
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "music_cancion_id", foreignKey = @ForeignKey(name = "fk_publicacion_music"))
    private com.seatour.seatour.model.music.Cancion cancionMusic;
    @Column(name = "music_inicio_segundo")
    private Integer inicioMusicaSegundo;
    @Column(nullable = false, updatable = false)
    private Instant creadaEn;
    @Column(nullable = false)
    private Instant actualizadaEn;
    private Instant eliminadaEn;
    // Ocultar no libera la reserva: solo eliminar permite volver a publicar.
    @Column(nullable = false)
    private boolean oculta;
    @org.hibernate.annotations.OptimisticLock(excluded = true)
    @Enumerated(EnumType.STRING) @Column(name = "estado_publicacion_ia", nullable = false, length = 32)
    private EstadoPublicacionIA estadoPublicacionIA = EstadoPublicacionIA.PUBLICADO;
    @Version
    private long version;

    protected PublicacionExperiencia() {}
    public PublicacionExperiencia(Reserva reserva, String descripcion) {
        this.reserva = java.util.Objects.requireNonNull(reserva);
        editar(descripcion);
        creadaEn = actualizadaEn;
    }
    public void editar(String descripcion) {
        if (descripcion == null || descripcion.isBlank() || descripcion.strip().length() > 1000)
            throw new IllegalArgumentException("La descripción es obligatoria y admite hasta 1000 caracteres");
        this.descripcion = descripcion.strip();
        actualizadaEn = Instant.now();
    }
    public void eliminar() {
        if (eliminadaEn == null) eliminadaEn = actualizadaEn = Instant.now();
    }
    /** Solo tras acreditar un retiro ADMIN y comprobar que la reserva continúa libre. */
    public void corregirRetiroAdministrativo() {
        eliminadaEn = null; actualizadaEn = Instant.now();
    }
    public void cambiarVisibilidad(boolean oculta) {
        this.oculta = oculta;
        actualizadaEn = Instant.now();
    }
    public void registrarCambioFotografias() { actualizadaEn = Instant.now(); }
    public void iniciarModeracionPreventiva(boolean habilitada) {
        if (habilitada) estadoPublicacionIA = EstadoPublicacionIA.PENDIENTE_OPENAI;
    }
    public void reevaluarPreventivamente(boolean habilitada) {
        if (habilitada || isRetenidaIA())
            estadoPublicacionIA = habilitada ? EstadoPublicacionIA.PENDIENTE_OPENAI : EstadoPublicacionIA.REVISION_ADMIN;
    }
    public void estadoPreventivo(EstadoPublicacionIA estado) { estadoPublicacionIA = java.util.Objects.requireNonNull(estado); }
    public EstadoPublicacionIA getEstadoPublicacionIA() { return estadoPublicacionIA; }
    public boolean isRetenidaIA() { return estadoPublicacionIA != EstadoPublicacionIA.PUBLICADO; }
    public Long getId() { return id; }
    public com.seatour.seatour.model.music.Cancion getCancionMusic() { return cancionMusic; }
    public Integer getInicioMusicaSegundo() { return inicioMusicaSegundo; }
    public void cambiarMusica(com.seatour.seatour.model.music.Cancion cancion, Integer inicio) {
        cancionMusic = cancion;
        inicioMusicaSegundo = inicio;
        actualizadaEn = Instant.now();
    }
    public Reserva getReserva() { return reserva; }
    public String getDescripcion() { return descripcion; }
    public Instant getCreadaEn() { return creadaEn; }
    public Instant getActualizadaEn() { return actualizadaEn; }
    public Instant getEliminadaEn() { return eliminadaEn; }
    public boolean isOculta() { return oculta; }
    public long getVersion() { return version; }
}
