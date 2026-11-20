package com.seatour.seatour.service;

import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.validation.annotation.Validated;

import java.util.LinkedHashMap;
import java.util.Map;

/** Sin diferencias numéricas por defecto. Los perfiles específicos requieren un fundamento documentado. */
@Component
@Validated
@ConfigurationProperties(prefix = "seatour.evaluacion-meteorologica")
public class ConfiguracionPerfilesMeteorologicos {
    @Valid
    @NotNull
    private Map<@Pattern(regexp = "[A-Z][A-Z0-9_]{0,63}") String, @NotNull @Valid Perfil> perfiles = iniciales();

    private static Map<String, Perfil> iniciales() {
        var perfiles = new LinkedHashMap<String, Perfil>();
        perfiles.put("AVISTAMIENTO_FAUNA_MARINA", new Perfil());
        perfiles.put("PASEO_EMBARCACION", new Perfil());
        perfiles.put("PESCA_RECREATIVA", new Perfil());
        return perfiles;
    }

    public Map<String, Perfil> getPerfiles() { return perfiles; }
    public void setPerfiles(Map<String, Perfil> valor) { perfiles = valor; }

    public static class Perfil {
        private String fundamento;
        private CriteriosMarinos.Bandas criterios;

        public String getFundamento() { return fundamento; }
        public void setFundamento(String valor) { fundamento = valor; }
        public CriteriosMarinos.Bandas getCriterios() { return criterios; }
        public void setCriterios(CriteriosMarinos.Bandas valor) { criterios = valor; }

        @AssertTrue(message = "Un perfil con referencias específicas requiere un fundamento documentado")
        public boolean isFundamentado() {
            return criterios == null || fundamento != null && !fundamento.isBlank();
        }
    }
}
