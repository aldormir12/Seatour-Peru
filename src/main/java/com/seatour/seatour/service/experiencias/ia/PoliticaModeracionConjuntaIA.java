package com.seatour.seatour.service.experiencias.ia;

import com.seatour.seatour.dto.contextual.ContextualDtos;
import com.seatour.seatour.model.experiencias.*;
import com.seatour.seatour.service.contextual.ConfiguracionContextualGroq;
import com.seatour.seatour.service.contextual.ServicioContextualGroq;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import java.util.LinkedHashMap;

/** Regla conjunta versionada. No cambia las decisiones originales ni los umbrales OpenAI. */
@Service
public class PoliticaModeracionConjuntaIA {
    private final ConfiguracionModeracionIA config;
    private final PoliticaModeracionIA politica;
    private final ConfiguracionContextualGroq contextual;
    private final ServicioContextualGroq groq;
    private final String proveedor;
    public PoliticaModeracionConjuntaIA(ConfiguracionModeracionIA config, PoliticaModeracionIA politica,
            ConfiguracionContextualGroq contextual, ServicioContextualGroq groq,
            @Value("${seatour.experiencias.moderacion-ia.proveedor:openai}") String proveedor) {
        this.config = config; this.politica = politica; this.contextual = contextual;
        this.groq = groq; this.proveedor = proveedor;
    }
    /** La vigencia del contenido y la prioridad ADMIN se comprueban bajo bloqueo por el servicio de evaluación. */
    public boolean permite(EvaluacionContextualGroq c) {
        var e = c.getEvaluacion();
        if (!"openai".equals(proveedor) || !config.isEvaluacionHabilitada()
                || !config.isAccionesAutomaticasHabilitadas() || !config.isPoliticaCalibrada()
                || !contextual.isHabilitado() || c.getEstado() != EvaluacionContextualGroq.Estado.COMPLETADA
                || c.getDecisionContextual() != ContextualDtos.Decision.BLOQUEADO
                || c.getDecisionFinal() != EvaluacionModeracionIA.Decision.BLOQUEADO
                || c.getCategoria() == null || !c.getCategoria().esInfraccionGrave()
                || !Boolean.TRUE.equals(c.getRevisionHumana())
                || c.getExplicacion() == null || c.getExplicacion().isBlank()
                || c.getExplicacion().codePointCount(0, c.getExplicacion().length()) > 350
                || c.getEvaluadaEn() == null || c.getUltimoError() != null
                || !"openai/gpt-oss-safeguard-20b".equals(c.getModelo())
                || !c.getModelo().equals(contextual.getModelo()) || !c.getModelo().equals(c.getModeloRespuesta())
                || !ServicioContextualGroq.VERSION_POLITICA.equals(c.getPolitica())
                || !c.getHuellaPolitica().equals(groq.huellaPolitica())
                || e.getEstado() != EvaluacionModeracionIA.Estado.COMPLETADA
                || e.getDecision() == null || e.getDecision() == EvaluacionModeracionIA.Decision.APROBADO
                || e.getAplicadaEn() != null
                || !config.getModelo().equals(e.getModelo()) || !politica.identificador().equals(e.getPolitica())
                || e.getEvaluadaEn() == null || c.getCreadaEn().isBefore(e.getEvaluadaEn())
                || c.getEvaluadaEn().isBefore(c.getCreadaEn())) return false;
        var categorias = new LinkedHashMap<String, ProveedorModeracionIA.Categoria>();
        e.getCategorias().forEach((nombre, valor) -> categorias.put(nombre, new ProveedorModeracionIA.Categoria(
                valor.isMarcada(), valor.getPuntuacion(), valor.isAplicaTexto(), valor.isAplicaImagen())));
        var resultado = new ProveedorModeracionIA.Resultado(e.getModeloRespuesta(), Boolean.TRUE.equals(e.getMarcado()), categorias);
        // No se comparan scores de modelos diferentes ni se añaden cortes numéricos no calibrados.
        boolean concordante = switch (c.getCategoria()) {
            case AMENAZA_DIRECTA -> politica.amenazaTextualDetectada(resultado, e.getTipo());
            case ACOSO_GRAVE, INSULTO_PERSONAL_GRAVE -> politica.ataquePersonalDetectado(resultado, e.getTipo());
            default -> false;
        };
        return concordante && politica.decidir(resultado, e.getTipo()) == e.getDecision();
    }
    public String motivo(EvaluacionContextualGroq c) {
        return motivoAutor(c) + "; corroboración OpenAI + Groq. OpenAI #"
                + c.getEvaluacion().getId() + "; Groq #" + c.getId() + "; política " + c.getPolitica() + ".";
    }
    public String motivoAutor(EvaluacionContextualGroq c) {
        return switch (c.getCategoria()) {
            case AMENAZA_DIRECTA -> "Amenaza directa de violencia física grave";
            case ACOSO_GRAVE -> "Acoso personal evidente: persecución u hostigamiento explícito y grave";
            case INSULTO_PERSONAL_GRAVE -> "Insulto personal especialmente agresivo y degradante";
            default -> throw new IllegalStateException("La categoría no permite una sanción automática");
        };
    }
}
