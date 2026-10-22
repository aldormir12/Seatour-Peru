package com.seatour.seatour.model.experiencias;

import com.seatour.seatour.model.Usuario;
import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "experiencias_denuncias", uniqueConstraints =
        @UniqueConstraint(name = "uk_experiencia_denuncia_ciclo", columnNames = {"incidente_id", "ciclo", "denunciante_id"}))
public class DenunciaExperiencia {
    public enum Motivo { SPAM, ACOSO, ODIO, VIOLENCIA, CONTENIDO_SEXUAL, FRAUDE, OTRO }
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "incidente_id", nullable = false, updatable = false)
    private IncidenteExperiencia incidente;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "denunciante_id", nullable = false, updatable = false)
    private Usuario denunciante;
    @Column(nullable = false, updatable = false)
    private int ciclo;
    @Enumerated(EnumType.STRING) @Column(nullable = false, updatable = false, length = 32)
    private Motivo motivo;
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

    protected DenunciaExperiencia() {}
    public DenunciaExperiencia(IncidenteExperiencia incidente, Usuario denunciante, Motivo motivo,
            String detalle, String evidencia, String huella, long versionContenido) {
        this.incidente = incidente; this.denunciante = denunciante; ciclo = incidente.getCiclo();
        this.motivo = motivo; this.detalle = detalle; this.evidencia = evidencia;
        huellaContenido = huella; this.versionContenido = versionContenido; creadaEn = Instant.now();
    }
    public Long getId() { return id; }
    public Usuario getDenunciante() { return denunciante; }
    public int getCiclo() { return ciclo; }
    public Motivo getMotivo() { return motivo; }
    public String getDetalle() { return detalle; }
    public String getEvidencia() { return evidencia; }
    public String getHuellaContenido() { return huellaContenido; }
    public long getVersionContenido() { return versionContenido; }
    public Instant getCreadaEn() { return creadaEn; }
}
