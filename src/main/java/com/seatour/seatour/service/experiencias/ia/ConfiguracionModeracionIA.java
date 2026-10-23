package com.seatour.seatour.service.experiencias.ia;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import java.util.*;

@Component
@ConfigurationProperties(prefix = "seatour.experiencias.moderacion-ia")
public class ConfiguracionModeracionIA {
    private boolean evaluacionHabilitada;
    private boolean accionesAutomaticasHabilitadas;
    private boolean politicaCalibrada;
    private int maxIntentos = 4;
    private int solicitudesPorMinuto = 10;
    private int solicitudesPorDia = 500;
    private int lote = 10;
    public int getMaxIntentos() { return Math.max(1, Math.min(10, maxIntentos)); }
    public void setMaxIntentos(int valor) { maxIntentos = valor; }
    public int getSolicitudesPorMinuto() { return Math.max(1, solicitudesPorMinuto); }
    public void setSolicitudesPorMinuto(int valor) { solicitudesPorMinuto = valor; }
    public int getSolicitudesPorDia() { return Math.max(1, solicitudesPorDia); }
    public void setSolicitudesPorDia(int valor) { solicitudesPorDia = valor; }
    public int getLote() { return Math.max(1, Math.min(50, lote)); }
    public void setLote(int valor) { lote = valor; }
    private String modelo = "omni-moderation-latest";
    private String politica = "inicial-conservadora-v2";
    // Modelo observado en respuestas reales. No implica calibración estadística de sus scores.
    private Set<String> modelosRespuestaCalibrados = new LinkedHashSet<>(Set.of("omni-moderation-latest"));
    public static final Set<String> CATEGORIAS_TEXTO = Set.of("harassment", "harassment/threatening",
            "hate", "hate/threatening", "illicit", "illicit/violent", "self-harm", "self-harm/intent",
            "self-harm/instructions", "sexual", "sexual/minors", "violence", "violence/graphic");
    public static final Set<String> CATEGORIAS_IMAGEN = Set.of("self-harm", "self-harm/intent",
            "self-harm/instructions", "sexual", "violence", "violence/graphic");
    private Reglas texto = reglasTexto();
    private Reglas imagen = reglasImagen();
    private static Reglas reglasTexto() {
        var reglas = new Reglas();
        reglas.categoriasRequeridas.addAll(CATEGORIAS_TEXTO);
        reglas.umbralesGraves.putAll(Map.of("sexual/minors", 0.98, "hate/threatening", 0.995,
                "harassment/threatening", 0.950, "illicit/violent", 0.99, "self-harm/instructions", 0.995));
        reglas.confirmacionesGraves.putAll(Map.of(
                "sexual/minors", new Confirmacion("sexual", 0.90),
                "hate/threatening", new Confirmacion("hate", 0.95),
                "harassment/threatening", new Confirmacion("harassment", 0.950),
                "illicit/violent", new Confirmacion("illicit", 0.90),
                "self-harm/instructions", new Confirmacion("self-harm", 0.95)));
        return reglas;
    }
    private static Reglas reglasImagen() {
        var reglas = new Reglas();
        reglas.categoriasRequeridas.addAll(CATEGORIAS_IMAGEN);
        reglas.umbralesGraves.putAll(Map.of("sexual", 0.80, "violence/graphic", 0.995));
        reglas.confirmacionesGraves.put("violence/graphic", new Confirmacion("violence", 0.97));
        return reglas;
    }
    public static class Confirmacion {
        private String categoria;
        private double umbral;
        public Confirmacion() {}
        public Confirmacion(String categoria, double umbral) { this.categoria = categoria; this.umbral = umbral; }
        public String getCategoria() { return categoria; }
        public void setCategoria(String valor) { categoria = valor; }
        public double getUmbral() { return umbral; }
        public void setUmbral(double valor) { umbral = valor; }
    }
    public static class Reglas {
        private Set<String> categoriasRequeridas = new LinkedHashSet<>();
        // Compatibilidad de configuración 3A: estos scores ya no vetan un resultado sin marcas.
        private Map<String, Double> umbralesRevision = new LinkedHashMap<>();
        private Map<String, Double> umbralesGraves = new LinkedHashMap<>();
        private Map<String, Confirmacion> confirmacionesGraves = new LinkedHashMap<>();
        public Set<String> getCategoriasRequeridas() { return categoriasRequeridas; }
        public void setCategoriasRequeridas(Set<String> valor) { categoriasRequeridas = valor; }
        public Map<String, Double> getUmbralesRevision() { return umbralesRevision; }
        public void setUmbralesRevision(Map<String, Double> valor) { umbralesRevision = valor; }
        public Map<String, Double> getUmbralesGraves() { return umbralesGraves; }
        public void setUmbralesGraves(Map<String, Double> valor) { umbralesGraves = valor; }
        public Map<String, Confirmacion> getConfirmacionesGraves() { return confirmacionesGraves; }
        public void setConfirmacionesGraves(Map<String, Confirmacion> valor) { confirmacionesGraves = valor; }
    }
    public boolean isEvaluacionHabilitada() { return evaluacionHabilitada; }
    public void setEvaluacionHabilitada(boolean valor) { evaluacionHabilitada = valor; }
    public boolean isAccionesAutomaticasHabilitadas() { return accionesAutomaticasHabilitadas; }
    public void setAccionesAutomaticasHabilitadas(boolean valor) { accionesAutomaticasHabilitadas = valor; }
    public boolean isPoliticaCalibrada() { return politicaCalibrada; }
    public void setPoliticaCalibrada(boolean valor) { politicaCalibrada = valor; }
    public String getModelo() { return modelo; }
    public void setModelo(String valor) { modelo = valor; }
    public String getPolitica() { return politica; }
    public void setPolitica(String valor) { politica = valor; }
    public Set<String> getModelosRespuestaCalibrados() { return modelosRespuestaCalibrados; }
    public void setModelosRespuestaCalibrados(Set<String> valor) { modelosRespuestaCalibrados = valor; }
    public Reglas getTexto() { return texto; }
    public void setTexto(Reglas valor) { texto = valor; }
    public Reglas getImagen() { return imagen; }
    public void setImagen(Reglas valor) { imagen = valor; }
}
