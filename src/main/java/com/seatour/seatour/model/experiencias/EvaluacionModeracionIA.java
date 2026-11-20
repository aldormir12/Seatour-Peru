package com.seatour.seatour.model.experiencias;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.*;

@Entity
@Table(name = "experiencias_evaluaciones_ia", uniqueConstraints = @UniqueConstraint(
        name = "uk_experiencia_evaluacion_ia", columnNames = {"clave_objetivo", "version_contenido",
        "version_publicacion", "huella_entrada", "huella_contexto", "modelo", "politica"}))
public class EvaluacionModeracionIA {
    public enum Tipo { TEXTO_PUBLICACION, TEXTO_COMENTARIO, IMAGEN }
    public enum Estado { PENDIENTE, EN_PROCESO, COMPLETADA, OBSOLETA }
    public enum Decision { APROBADO, REVISION, BLOQUEADO }
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "publicacion_id", nullable = false, updatable = false)
    private PublicacionExperiencia publicacion;
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "comentario_id", updatable = false)
    private ComentarioExperiencia comentario;
    // Identificador histórico, SIN FK: las fotografías se eliminan físicamente.
    @Column(updatable = false) private Long fotografiaId;
    @Column(length = 255, updatable = false) private String archivoImagen;
    @Column(length = 1000, updatable = false) private String texto;
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32, updatable = false)
    private Tipo tipo;
    @Column(nullable = false, length = 80, updatable = false) private String claveObjetivo;
    @Column(nullable = false, updatable = false) private long versionContenido;
    @Column(nullable = false, updatable = false) private long versionPublicacion;
    @Column(nullable = false, length = 64, updatable = false) private String huellaEntrada;
    @Column(nullable = false, length = 64, updatable = false) private String huellaContexto;
    @Column(nullable = false, length = 100, updatable = false) private String modelo;
    @Column(nullable = false, length = 100, updatable = false) private String politica;
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32)
    private Estado estado = Estado.PENDIENTE;
    @Enumerated(EnumType.STRING) @Column(length = 32) private Decision decision;
    @Column(length = 100) private String modeloRespuesta;
    private Boolean marcado;
    @ElementCollection
    @CollectionTable(name = "experiencias_evaluaciones_ia_categorias", joinColumns = @JoinColumn(name = "evaluacion_id"))
    @MapKeyColumn(name = "categoria", length = 100)
    private Map<String, CategoriaModeracionIA> categorias = new LinkedHashMap<>();
    @Column(nullable = false, updatable = false) private Instant solicitadaEn;
    private Instant iniciadaEn;
    private Instant evaluadaEn;
    private Instant aplicadaEn;
    private Instant reintentarEn;
    private Instant ultimaFallaEn;
    private Instant venceEn;
    private UUID token;
    @Column(nullable = false) private int intentos;
    @Column(nullable = false) private boolean reintentosAgotados;
    @Column(length = 100) private String ultimoError;
    @Column(length = 100) private String motivoNoAplicacion;
    @Version private long version;

    protected EvaluacionModeracionIA() {}
    public EvaluacionModeracionIA(PublicacionExperiencia p, ComentarioExperiencia c, Tipo tipo,
            Long fotoId, String archivo, String texto, String huellaEntrada, String huellaContexto,
            String modelo, String politica) {
        publicacion = p; comentario = c; this.tipo = tipo; fotografiaId = fotoId; archivoImagen = archivo;
        this.texto = texto; claveObjetivo = clave(tipo, p.getId(), c == null ? null : c.getId(), fotoId);
        versionContenido = c == null ? p.getVersion() : c.getVersion(); versionPublicacion = p.getVersion();
        this.huellaEntrada = huellaEntrada; this.huellaContexto = huellaContexto;
        this.modelo = modelo; this.politica = politica; solicitadaEn = Instant.now();
    }
    public static String clave(Tipo tipo, Long p, Long c, Long foto) {
        return tipo.name() + ":" + (tipo == Tipo.IMAGEN ? foto : tipo == Tipo.TEXTO_COMENTARIO ? c : p);
    }
    public boolean puedeTomarse(Instant ahora) {
        return !reintentosAgotados && aplicadaEn == null && (estado == Estado.PENDIENTE && (reintentarEn == null || !reintentarEn.isAfter(ahora))
                || estado == Estado.EN_PROCESO && venceEn != null && !venceEn.isAfter(ahora));
    }
    public UUID tomar(Instant ahora) {
        estado = Estado.EN_PROCESO; token = UUID.randomUUID(); iniciadaEn = ahora;
        venceEn = ahora.plusSeconds(300); intentos++; ultimoError = null; reintentarEn = null;
        return token;
    }
    public boolean corresponde(UUID token) {
        return estado == Estado.EN_PROCESO && Objects.equals(this.token, token)
                && venceEn != null && venceEn.isAfter(Instant.now());
    }
    public void noDisponible() {
        if (estado == Estado.PENDIENTE || estado == Estado.EN_PROCESO && venceEn != null && !venceEn.isAfter(Instant.now())) {
            estado = Estado.PENDIENTE; decision = null; token = null; venceEn = null;
            ultimoError = "PROVEEDOR_NO_DISPONIBLE"; ultimaFallaEn = Instant.now();
        }
    }
    public void entradaNoDisponible() {
        estado = Estado.PENDIENTE; decision = null; token = null; venceEn = null;
        ultimoError = "ENTRADA_NO_DISPONIBLE"; ultimaFallaEn = Instant.now();
        reintentarEn = Instant.now().plusSeconds(60);
    }
    public void fallar(UUID token) {
        if (!corresponde(token)) return;
        estado = Estado.PENDIENTE; decision = null; ultimoError = "EVALUACION_FALLIDA";
        ultimaFallaEn = Instant.now();
        this.token = null; venceEn = null; reintentarEn = Instant.now().plusSeconds(60);
    }
    public void suspender(String codigo) {
        estado = Estado.PENDIENTE; decision = null; token = null; venceEn = null;
        reintentosAgotados = true; ultimoError = codigo; ultimaFallaEn = Instant.now(); reintentarEn = null;
    }
    public void fallar(UUID token, String codigo, boolean reintentable, int maxIntentos, long espera) {
        if (!corresponde(token)) return;
        if (!reintentable || intentos >= maxIntentos) { suspender(codigo); return; }
        fallar(token);
        ultimoError = codigo;
        reintentarEn = Instant.now().plusSeconds(Math.max(espera, Math.min(3600, 30L << Math.min(intentos, 6))));
    }
    public void aplazar(UUID token, Instant hasta) {
        if (!corresponde(token)) return;
        estado = Estado.PENDIENTE; decision = null; this.token = null; venceEn = null;
        intentos = Math.max(0, intentos - 1); reintentarEn = hasta; ultimoError = "CUOTA_LOCAL";
    }
    public void completar(String modeloRespuesta, boolean marcado, Map<String, CategoriaModeracionIA> categorias,
            Decision decision, boolean vigente) {
        this.modeloRespuesta = modeloRespuesta; this.marcado = marcado; this.categorias = new LinkedHashMap<>(categorias);
        this.decision = decision; evaluadaEn = Instant.now();
        estado = vigente ? Estado.COMPLETADA : Estado.OBSOLETA; token = null; venceEn = null;
        ultimoError = vigente ? null : "EVALUACION_OBSOLETA";
    }
    public void obsoleta() { estado = Estado.OBSOLETA; token = null; venceEn = null; ultimoError = "EVALUACION_OBSOLETA"; }
    public void aplicada() { aplicadaEn = Instant.now(); }
    public void omitirAccion(String motivo) { motivoNoAplicacion = motivo; }
    public Long getId() { return id; }
    public PublicacionExperiencia getPublicacion() { return publicacion; }
    public ComentarioExperiencia getComentario() { return comentario; }
    public Long getFotografiaId() { return fotografiaId; }
    public String getArchivoImagen() { return archivoImagen; }
    public String getTexto() { return texto; }
    public Tipo getTipo() { return tipo; }
    public String getClaveObjetivo() { return claveObjetivo; }
    public long getVersionContenido() { return versionContenido; }
    public long getVersionPublicacion() { return versionPublicacion; }
    public String getHuellaEntrada() { return huellaEntrada; }
    public String getHuellaContexto() { return huellaContexto; }
    public String getModelo() { return modelo; }
    public String getPolitica() { return politica; }
    public Estado getEstado() { return estado; }
    public Decision getDecision() { return decision; }
    public Map<String, CategoriaModeracionIA> getCategorias() { return Collections.unmodifiableMap(categorias); }
    public String getModeloRespuesta() { return modeloRespuesta; }
    public Boolean getMarcado() { return marcado; }
    public Instant getEvaluadaEn() { return evaluadaEn; }
    public Instant getAplicadaEn() { return aplicadaEn; }
    public Instant getSolicitadaEn() { return solicitadaEn; }
    public Instant getIniciadaEn() { return iniciadaEn; }
    public Instant getReintentarEn() { return reintentarEn; }
    public Instant getUltimaFallaEn() { return ultimaFallaEn; }
    public int getIntentos() { return intentos; }
    public boolean isReintentosAgotados() { return reintentosAgotados; }
    public String getUltimoError() { return ultimoError; }
    public String getMotivoNoAplicacion() { return motivoNoAplicacion; }
}
