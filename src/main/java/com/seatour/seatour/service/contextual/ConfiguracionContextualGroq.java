package com.seatour.seatour.service.contextual;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.validation.annotation.Validated;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Max;

@Component
@Validated
@ConfigurationProperties(prefix = "seatour.contextual-groq")
public class ConfiguracionContextualGroq {
    private boolean habilitado;
    private String modelo = "openai/gpt-oss-safeguard-20b";
    private int conexionSegundos = 5;
    private int lecturaSegundos = 60;
    @Min(1) @Max(1000000) private int solicitudesPorMinuto = 3;
    @Min(512) @Max(100000000) private int tokensPorMinuto = 2000;

    public boolean isHabilitado() { return habilitado; }
    public void setHabilitado(boolean valor) { habilitado = valor; }
    public String getModelo() { return modelo; }
    public void setModelo(String valor) { modelo = valor; }
    public int getConexionSegundos() { return Math.max(1, Math.min(15, conexionSegundos)); }
    public void setConexionSegundos(int valor) { conexionSegundos = valor; }
    public int getLecturaSegundos() { return Math.max(1, Math.min(90, lecturaSegundos)); }
    public void setLecturaSegundos(int valor) { lecturaSegundos = valor; }
    public int getSolicitudesPorMinuto() { return solicitudesPorMinuto; }
    public void setSolicitudesPorMinuto(int valor) { solicitudesPorMinuto = valor; }
    public int getTokensPorMinuto() { return tokensPorMinuto; }
    public void setTokensPorMinuto(int valor) { tokensPorMinuto = valor; }
}
