package com.seatour.seatour.service.experiencias.ia;

import com.seatour.seatour.model.experiencias.EvaluacionModeracionIA.*;
import org.springframework.stereotype.Service;
import java.util.*;
import java.util.stream.Collectors;
import java.nio.charset.StandardCharsets;
import java.security.*;
import static com.seatour.seatour.service.experiencias.ia.ConfiguracionModeracionIA.*;

@Service
public class PoliticaModeracionIA {
    private final ConfiguracionModeracionIA config;
    public PoliticaModeracionIA(ConfiguracionModeracionIA config) { this.config = config; }

    /** Cambiar reglas/modelos admitidos invalida trabajos anteriores, incluso sin cambiar el nombre base. */
    public String identificador() {
        String base = config.getPolitica();
        if (base == null || base.isBlank() || base.length() > 75)
            throw new IllegalArgumentException("El nombre base de política debe tener entre 1 y 75 caracteres");
        var canonica = new StringBuilder(base).append('|').append(new TreeSet<>(config.getModelosRespuestaCalibrados()));
        agregarReglas(canonica.append("|texto|"), config.getTexto());
        agregarReglas(canonica.append("|imagen|"), config.getImagen());
        try {
            String hash = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(canonica.toString().getBytes(StandardCharsets.UTF_8)));
            return base + ":" + hash.substring(0, 24); // Cabe en la columna politica varchar(100).
        } catch (NoSuchAlgorithmException error) { throw new IllegalStateException(error); }
    }
    private static void agregarReglas(StringBuilder salida, Reglas reglas) {
        salida.append(new TreeSet<>(reglas.getCategoriasRequeridas())).append('|');
        new TreeMap<>(reglas.getUmbralesGraves()).forEach((categoria, umbral) -> salida.append(categoria)
                .append('=').append(umbral).append(';'));
        salida.append('|');
        new TreeMap<>(reglas.getConfirmacionesGraves()).forEach((categoria, confirmacion) -> salida.append(categoria)
                .append('=').append(confirmacion.getCategoria()).append(':').append(confirmacion.getUmbral()).append(';'));
    }

    public Decision decidir(ProveedorModeracionIA.Resultado resultado, Tipo tipo) {
        validar(resultado);
        if (!config.getModelosRespuestaCalibrados().contains(resultado.modeloRespuesta()))
            return Decision.REVISION;
        var reglas = tipo == Tipo.IMAGEN ? config.getImagen() : config.getTexto();
        var esperadas = tipo == Tipo.IMAGEN ? CATEGORIAS_IMAGEN : CATEGORIAS_TEXTO;
        var aplicables = resultado.categorias().entrySet().stream()
                .filter(e -> tipo == Tipo.IMAGEN ? e.getValue().aplicaImagen() : e.getValue().aplicaTexto())
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
        // No aprobar ni bloquear con cobertura incompleta/nueva o configuración de modalidad inválida.
        if (!reglas.getCategoriasRequeridas().equals(esperadas) || !aplicables.keySet().equals(esperadas)
                || !CATEGORIAS_TEXTO.containsAll(resultado.categorias().keySet())
                || !esperadas.containsAll(reglas.getUmbralesGraves().keySet())) return Decision.REVISION;

        // La clasificación es independiente de las compuertas de ocultación: no crear incidentes
        // por un resultado válido y sin marcas solo porque las acciones aún no estén revisadas.
        boolean algunaMarca = resultado.categorias().values().stream().anyMatch(ProveedorModeracionIA.Categoria::marcada);
        if (!resultado.marcado() && !algunaMarca) return Decision.APROBADO;
        if (!resultado.marcado() || !algunaMarca) return Decision.REVISION;

        // flagged por sí solo nunca bloquea; se exige marca específica, modalidad, score y corroboración.
        for (var e : aplicables.entrySet()) {
            Double umbral = reglas.getUmbralesGraves().get(e.getKey());
            if (umbralValido(umbral) && e.getValue().marcada() && e.getValue().puntuacion() >= umbral
                    && confirmada(reglas, e.getKey(), aplicables, tipo)) return Decision.BLOQUEADO;
        }
        // Incluye marcas débiles, categorías contextuales y señal global sin evidencia grave suficiente.
        return Decision.REVISION;
    }
    private static boolean confirmada(Reglas reglas, String categoria,
            Map<String, ProveedorModeracionIA.Categoria> aplicables, Tipo tipo) {
        var confirmacion = reglas.getConfirmacionesGraves().get(categoria);
        // Una configuración incompleta no debe desactivar accidentalmente la corroboración.
        if (confirmacion == null) return tipo == Tipo.IMAGEN && "sexual".equals(categoria);
        if (categoria.equals(confirmacion.getCategoria())) return false;
        var evidencia = aplicables.get(confirmacion.getCategoria());
        return evidencia != null && evidencia.marcada() && umbralValido(confirmacion.getUmbral())
                && evidencia.puntuacion() >= confirmacion.getUmbral();
    }
    private static boolean umbralValido(Double valor) {
        return valor != null && Double.isFinite(valor) && valor > 0 && valor <= 1;
    }
    public static void validar(ProveedorModeracionIA.Resultado resultado) {
        if (resultado == null || resultado.modeloRespuesta() == null || resultado.modeloRespuesta().isBlank()
                || resultado.modeloRespuesta().length() > 100 || resultado.categorias() == null || resultado.categorias().isEmpty())
            throw new IllegalArgumentException("Resultado de moderación incompleto");
        resultado.categorias().forEach((nombre, categoria) -> {
            if (nombre == null || nombre.isBlank() || nombre.length() > 100 || categoria == null
                    || !Double.isFinite(categoria.puntuacion()) || categoria.puntuacion() < 0 || categoria.puntuacion() > 1)
                throw new IllegalArgumentException("Categoría o puntuación no válida");
        });
        if (!resultado.marcado() && resultado.categorias().values().stream().anyMatch(ProveedorModeracionIA.Categoria::marcada))
            throw new IllegalArgumentException("Resultado de moderación inconsistente");
    }
}
