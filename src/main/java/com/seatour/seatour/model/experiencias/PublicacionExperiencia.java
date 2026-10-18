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
    @Column(nullable = false, updatable = false)
    private Instant creadaEn;
    @Column(nullable = false)
    private Instant actualizadaEn;
    private Instant eliminadaEn;
    // Ocultar no libera la reserva: solo eliminar permite volver a publicar.
    @Column(nullable = false)
    private boolean oculta;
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
    public void cambiarVisibilidad(boolean oculta) {
        this.oculta = oculta;
        actualizadaEn = Instant.now();
    }
    public void registrarCambioFotografias() { actualizadaEn = Instant.now(); }
    public Long getId() { return id; }
    public Reserva getReserva() { return reserva; }
    public String getDescripcion() { return descripcion; }
    public Instant getCreadaEn() { return creadaEn; }
    public Instant getActualizadaEn() { return actualizadaEn; }
    public Instant getEliminadaEn() { return eliminadaEn; }
    public boolean isOculta() { return oculta; }
    public long getVersion() { return version; }
}
