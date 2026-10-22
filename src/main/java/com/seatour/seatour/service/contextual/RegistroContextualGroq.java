package com.seatour.seatour.service.contextual;

import com.seatour.seatour.model.experiencias.*;
import com.seatour.seatour.repository.experiencias.EvaluacionContextualGroqRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RegistroContextualGroq {
    private final EvaluacionContextualGroqRepository cola;
    private final ConfiguracionContextualGroq config;
    private final ServicioContextualGroq groq;
    public RegistroContextualGroq(EvaluacionContextualGroqRepository cola,
            ConfiguracionContextualGroq config, ServicioContextualGroq groq) {
        this.cola = cola; this.config = config; this.groq = groq;
    }
    // En la transacción OpenAI y bajo bloqueo raíz: la inserción no puede perderse tras commit.
    @Transactional(propagation = Propagation.MANDATORY)
    public void registrar(EvaluacionModeracionIA e) {
        if (e.getEstado() != EvaluacionModeracionIA.Estado.COMPLETADA
                || e.getTipo() == EvaluacionModeracionIA.Tipo.IMAGEN
                || e.getDecision() == null || e.getDecision() == EvaluacionModeracionIA.Decision.APROBADO) return;
        String modelo = config.getModelo();
        if (modelo == null || !modelo.matches("[A-Za-z0-9._/-]{1,100}")) return;
        if (!cola.existsByEvaluacion_IdAndModeloAndHuellaPolitica(e.getId(), modelo, groq.huellaPolitica()))
            cola.save(new EvaluacionContextualGroq(e, modelo, groq.versionPolitica(), groq.huellaPolitica()));
    }
}
