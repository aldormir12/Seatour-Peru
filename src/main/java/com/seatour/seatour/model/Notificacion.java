package com.seatour.seatour.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "notificaciones", uniqueConstraints = @UniqueConstraint(
        name = "uk_notificacion_usuario_clave", columnNames = {"usuario_id", "clave_deduplicacion"}),
        indexes = {
            @Index(name = "idx_notificacion_usuario_fecha", columnList = "usuario_id,creada_en,id"),
            @Index(name = "idx_notificacion_usuario_lectura", columnList = "usuario_id,leida_en")
        })
public class Notificacion {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "usuario_id", nullable = false, updatable = false)
    private Usuario usuario;
    @Column(name = "clave_deduplicacion", nullable = false, length = 200)
    private String claveDeduplicacion;
    @Column(nullable = false, updatable = false, length = 100)
    private String tipo;
    @Column(nullable = false, length = 200)
    private String titulo;
    @Column(nullable = false, length = 2000)
    private String mensaje;
    @Column(name = "creada_en", nullable = false)
    private Instant creadaEn;
    @Column(name = "leida_en")
    private Instant leidaEn;

    protected Notificacion() {}
    public Notificacion(Usuario usuario, String claveDeduplicacion, String tipo, String titulo, String mensaje) {
        this.usuario = usuario;
        this.claveDeduplicacion = claveDeduplicacion;
        this.tipo = tipo;
        this.titulo = titulo;
        this.mensaje = mensaje;
        this.creadaEn = Instant.now();
    }
    public String getClaveDeduplicacion() { return claveDeduplicacion; }
    /** Solo los avisos sociales actualizan contenido y fecha; el resto conserva su historial. */
    public void actualizarGrupoExperiencia(String clave, String titulo, String mensaje,
            Instant actividad, Instant lectura) {
        if (!("EXPERIENCIA_ME_GUSTA".equals(tipo) || "EXPERIENCIA_COMENTARIO".equals(tipo)))
            throw new IllegalStateException("La notificacion no es social");
        this.claveDeduplicacion = clave;
        this.titulo = titulo;
        this.mensaje = mensaje;
        this.creadaEn = actividad;
        this.leidaEn = lectura;
    }
    public Long getId() { return id; }
    public String getTipo() { return tipo; }
    public String getTitulo() { return titulo; }
    public String getMensaje() { return mensaje; }
    public Instant getCreadaEn() { return creadaEn; }
    public Instant getLeidaEn() { return leidaEn; }
    public boolean isLeida() { return leidaEn != null; }

    /** Identificadores derivados exclusivamente de claves internas de eventos. */
    public Long getReservaId() {
        String familia = tipo == null ? "" : tipo.split(":")[0];
        if (!java.util.Set.of("RESERVA_CREADA", "RESERVA_CONFIRMADA", "RESERVA_CANCELADA", "RESERVA_MODIFICADA").contains(familia)) return null;
        return identificadorEvento(familia, familia.equals("RESERVA_MODIFICADA"));
    }
    public Long getSalidaId() {
        if (!java.util.Set.of("SALIDA_REPROGRAMADA", "EMBARCACION_CAMBIADA", "SALIDA_CANCELADA", "SALIDA_COMPLETADA", "METEOROLOGIA_ADVERSA", "METEOROLOGIA_SIMULACION").contains(tipo == null ? "" : tipo)) return null;
        return identificadorEvento(tipo, false);
    }
    private Long identificadorEvento(String familia, boolean ultimo) {
        if (claveDeduplicacion == null || !claveDeduplicacion.startsWith(familia + ":")) return null;
        String[] partes = claveDeduplicacion.split(":");
        String valor = partes[ultimo ? partes.length - 1 : 1];
        if (!valor.matches("[1-9][0-9]*")) return null;
        try { return Long.valueOf(valor); } catch (NumberFormatException error) { return null; }
    }

    /** Destino social derivado de la clave interna, sin cambiar el esquema ni los avisos anteriores. */
    public Long getPublicacionExperienciaId() {
        if (!("EXPERIENCIA_ME_GUSTA".equals(tipo) || "EXPERIENCIA_COMENTARIO".equals(tipo) || "EXPERIENCIA_RESPUESTA".equals(tipo))) return null;
        if (claveDeduplicacion == null || !claveDeduplicacion.matches(tipo + ":[1-9][0-9]*:([1-9][0-9]*|GRUPO)")) return null;
        try {
            return Long.valueOf(claveDeduplicacion.split(":")[1]);
        } catch (NumberFormatException error) { return null; }
    }
}
