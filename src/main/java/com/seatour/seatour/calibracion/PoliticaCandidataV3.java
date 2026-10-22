package com.seatour.seatour.calibracion;

import com.seatour.seatour.model.experiencias.EvaluacionModeracionIA.Decision;
import com.seatour.seatour.model.experiencias.EvaluacionModeracionIA.Tipo;
import com.seatour.seatour.service.experiencias.ia.PoliticaModeracionIA;
import com.seatour.seatour.service.experiencias.ia.ProveedorModeracionIA;
import java.util.*;
import java.util.stream.Collectors;
import static com.seatour.seatour.service.experiencias.ia.ConfiguracionModeracionIA.*;

/** Hipótesis local, sin @Component ni integración con moderación, incidentes o persistencia. */
public final class PoliticaCandidataV3 {
    public static final String VERSION = "propuesta-v3-a-sin-corroboracion";
    // Congelados para aislar el efecto de retirar la corroboración, SIN bajar los límites de v2.
    private static final Map<String, Double> TEXTO = Map.of("sexual/minors", 0.98,
            "hate/threatening", 0.995, "harassment/threatening", 0.995,
            "illicit/violent", 0.99, "self-harm/instructions", 0.995);
    private static final Map<String, Double> IMAGEN = Map.of("sexual", 0.995, "violence/graphic", 0.995);
    public record Propuesta(Decision decision, String motivo, List<String> categoriasGraves) {}

    public Propuesta decidir(ProveedorModeracionIA.Resultado resultado, Tipo tipo) {
        PoliticaModeracionIA.validar(resultado);
        if (!"omni-moderation-latest".equals(resultado.modeloRespuesta())) return revision("MODELO_NO_ADMITIDO");
        var esperadas = tipo == Tipo.IMAGEN ? CATEGORIAS_IMAGEN : CATEGORIAS_TEXTO;
        var aplicables = resultado.categorias().entrySet().stream()
                .filter(e -> tipo == Tipo.IMAGEN ? e.getValue().aplicaImagen() : e.getValue().aplicaTexto())
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
        if (!aplicables.keySet().equals(esperadas) || !CATEGORIAS_TEXTO.containsAll(resultado.categorias().keySet()))
            return revision("COBERTURA_O_MODALIDAD_INCOMPATIBLE");
        boolean algunaMarca = resultado.categorias().values().stream().anyMatch(ProveedorModeracionIA.Categoria::marcada);
        if (!resultado.marcado() && !algunaMarca) return new Propuesta(Decision.APROBADO, "SIN_MARCAS", List.of());
        if (!resultado.marcado() || !algunaMarca) return revision("SENAL_GLOBAL_AMBIGUA");
        var umbrales = tipo == Tipo.IMAGEN ? IMAGEN : TEXTO;
        var graves = aplicables.entrySet().stream().filter(e -> e.getValue().marcada()
                && umbrales.containsKey(e.getKey()) && e.getValue().puntuacion() >= umbrales.get(e.getKey()))
                .map(Map.Entry::getKey).sorted().toList();
        return graves.isEmpty() ? revision("MARCA_CONTEXTUAL_O_SCORE_INSUFICIENTE")
                : new Propuesta(Decision.BLOQUEADO, "CATEGORIA_GRAVE_SIN_EXIGIR_PADRE", graves);
    }
    private static Propuesta revision(String motivo) { return new Propuesta(Decision.REVISION, motivo, List.of()); }
}
