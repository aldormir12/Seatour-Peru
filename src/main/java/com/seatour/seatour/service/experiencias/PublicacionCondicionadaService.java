package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.model.experiencias.*;
import com.seatour.seatour.repository.experiencias.*;
import com.seatour.seatour.service.experiencias.ia.*;
import com.seatour.seatour.service.contextual.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import java.util.*;
import static com.seatour.seatour.model.experiencias.EstadoPublicacionIA.*;

/** Solo bajo el lock raíz y tras validar vigencia/ADMIN. Nunca altera oculta/oculto. */
@Service
@Transactional(propagation = Propagation.MANDATORY)
public class PublicacionCondicionadaService {
    private final EvaluacionModeracionIARepository evaluaciones;
    private final EvaluacionContextualGroqRepository contextuales;
    private final FotografiaExperienciaRepository fotos;
    private final ConfiguracionModeracionIA config;
    private final PoliticaModeracionIA politica;
    private final ConfiguracionContextualGroq configuracionGroq;
    private final ServicioContextualGroq groq;
    private final AvisosPreventivosService avisos;
    private final EntradaModeracionIAService entradas;
    private final HuellaContenidoExperienciaService huellas;
    private final ColaModeracionIA cola;
    public PublicacionCondicionadaService(EvaluacionModeracionIARepository evaluaciones,
            EvaluacionContextualGroqRepository contextuales, FotografiaExperienciaRepository fotos,
            ConfiguracionModeracionIA config, PoliticaModeracionIA politica,
            ConfiguracionContextualGroq configuracionGroq, ServicioContextualGroq groq, AvisosPreventivosService avisos,
            EntradaModeracionIAService entradas, HuellaContenidoExperienciaService huellas, ColaModeracionIA cola) {
        this.evaluaciones = evaluaciones; this.contextuales = contextuales; this.fotos = fotos;
        this.config = config; this.politica = politica; this.configuracionGroq = configuracionGroq; this.groq = groq;
        this.avisos = avisos;
        this.entradas = entradas; this.huellas = huellas; this.cola = cola;
    }
    public void actualizar(EvaluacionModeracionIA e) {
        var p = e.getPublicacion(); var c = e.getComentario();
        if (c != null) {
            if (c.isRetenidaIA()) c.estadoPreventivo(estado(e));
            avisos.publicarAvisos(p);
            return;
        }
        if (!p.isRetenidaIA()) return; // Nunca volver a retener publicaciones históricas desde el worker.
        var actuales = evaluaciones.findByPublicacion_IdAndComentarioIsNullAndVersionPublicacionOrderByIdDesc(p.getId(), p.getVersion());
        String contexto = entradas.huellaTexto(huellas.calcular(p, null) + ":-");
        var seleccion = new LinkedHashMap<String, EvaluacionModeracionIA>();
        actuales.stream().filter(x -> config.getModelo().equals(x.getModelo()) && politica.identificador().equals(x.getPolitica())
                        && x.getVersionContenido() == p.getVersion() && contexto.equals(x.getHuellaContexto()))
                .forEach(x -> seleccion.putIfAbsent(x.getClaveObjetivo(), x));
        var texto = seleccion.get(EvaluacionModeracionIA.clave(EvaluacionModeracionIA.Tipo.TEXTO_PUBLICACION, p.getId(), null, null));
        EstadoPublicacionIA total = texto == null || !entradas.huellaTexto(p.getDescripcion()).equals(texto.getHuellaEntrada())
                ? PENDIENTE_OPENAI : estado(texto);
        for (var foto : fotos.findByPublicacion_IdOrderByPosicionAsc(p.getId())) {
            var evaluacion = seleccion.get(EvaluacionModeracionIA.clave(EvaluacionModeracionIA.Tipo.IMAGEN, p.getId(), null, foto.getId()));
            EstadoPublicacionIA estadoFoto = PENDIENTE_OPENAI;
            if (evaluacion != null) {
                try {
                    if (foto.getArchivo().equals(evaluacion.getArchivoImagen())
                            && entradas.huellaImagen(foto.getArchivo()).equals(evaluacion.getHuellaEntrada())) estadoFoto = estado(evaluacion);
                    else cola.registrar(p.getId(), null);
                } catch (EntradaModeracionIAService.EntradaNoDisponible error) { estadoFoto = REVISION_ADMIN; }
            }
            total = combinar(total, estadoFoto);
        }
        p.estadoPreventivo(total);
        avisos.publicarAvisos(p);
    }
    private EstadoPublicacionIA estado(EvaluacionModeracionIA e) {
        if (e.getEstado() != EvaluacionModeracionIA.Estado.COMPLETADA || e.getDecision() == null)
            return e.isReintentosAgotados() ? REVISION_ADMIN : PENDIENTE_OPENAI;
        if (e.getDecision() == EvaluacionModeracionIA.Decision.APROBADO) return PUBLICADO;
        if (e.getTipo() == EvaluacionModeracionIA.Tipo.IMAGEN) return REVISION_ADMIN;
        var contexto = contextuales.findByEvaluacion_IdAndModeloAndHuellaPolitica(
                e.getId(), configuracionGroq.getModelo(), groq.huellaPolitica()).orElse(null);
        if (contexto == null) return REVISION_ADMIN; // Sin tarea compatible no existe una aprobación implícita.
        return switch (contexto.getEstado()) {
            case COMPLETADA -> contexto.getDecisionFinal() == EvaluacionModeracionIA.Decision.APROBADO ? PUBLICADO : REVISION_ADMIN;
            case PENDIENTE, EN_PROCESO -> configuracionGroq.isHabilitado() ? PENDIENTE_GROQ : REVISION_ADMIN;
            default -> REVISION_ADMIN;
        };
    }
    private static EstadoPublicacionIA combinar(EstadoPublicacionIA a, EstadoPublicacionIA b) {
        if (a == REVISION_ADMIN || b == REVISION_ADMIN) return REVISION_ADMIN;
        if (a == PENDIENTE_OPENAI || b == PENDIENTE_OPENAI) return PENDIENTE_OPENAI;
        if (a == PENDIENTE_GROQ || b == PENDIENTE_GROQ) return PENDIENTE_GROQ;
        return PUBLICADO;
    }
}
