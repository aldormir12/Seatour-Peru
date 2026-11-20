package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.dto.experiencias.IncidentesDtos.*;
import com.seatour.seatour.model.experiencias.EvaluacionModeracionIA;
import com.seatour.seatour.repository.experiencias.*;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Consultas puras: no invoca al proveedor, no toma trabajos ni recalcula decisiones. */
@Service
@Transactional(readOnly = true)
public class ConsultaModeracionIaService {
    private final EvaluacionModeracionIARepository evaluaciones;
    private final IncidenteExperienciaRepository incidentes;
    private final PublicacionExperienciaRepository publicaciones;
    private final ComentarioExperienciaRepository comentarios;

    public ConsultaModeracionIaService(EvaluacionModeracionIARepository evaluaciones,
            IncidenteExperienciaRepository incidentes, PublicacionExperienciaRepository publicaciones,
            ComentarioExperienciaRepository comentarios) {
        this.evaluaciones = evaluaciones; this.incidentes = incidentes;
        this.publicaciones = publicaciones; this.comentarios = comentarios;
    }

    /** Historial del objetivo del incidente, incluidos ciclos/versiones anteriores. */
    public Pagina<EvaluacionIaDetalle> porIncidente(Long id, int pagina, int tamanio, LoginRespuesta actor) {
        exigirAdmin(actor);
        PropiedadPublicacionService.validarId(id);
        var incidente = incidentes.findById(id).orElseThrow(PropiedadPublicacionService::noEncontrada);
        return listar(incidente.getPublicacion().getId(),
                incidente.getComentario() == null ? null : incidente.getComentario().getId(), pagina, tamanio);
    }

    /** Sin comentarioId: texto e imágenes de la publicación. Con comentarioId: solo ese comentario/respuesta. */
    public Pagina<EvaluacionIaDetalle> porContenido(Long id, Long comentarioId, int pagina, int tamanio, LoginRespuesta actor) {
        exigirAdmin(actor);
        PropiedadPublicacionService.validarId(id);
        if (!publicaciones.existsById(id)) throw PropiedadPublicacionService.noEncontrada();
        if (comentarioId != null) {
            PropiedadPublicacionService.validarId(comentarioId);
            comentarios.findByIdAndPublicacion_Id(comentarioId, id).orElseThrow(PropiedadPublicacionService::noEncontrada);
        }
        return listar(id, comentarioId, pagina, tamanio);
    }

    private Pagina<EvaluacionIaDetalle> listar(Long id, Long comentarioId, int pagina, int tamanio) {
        IncidenteExperienciaService.validarPagina(pagina, tamanio);
        var solicitud = PageRequest.of(pagina, tamanio);
        var ids = comentarioId == null ? evaluaciones.listarIdsPublicacion(id, solicitud)
                : evaluaciones.listarIdsComentario(id, comentarioId, solicitud);
        Map<Long, EvaluacionModeracionIA> porId = ids.isEmpty() ? Map.of() :
                evaluaciones.consultarConCategorias(ids.getContent()).stream()
                        .collect(Collectors.toMap(EvaluacionModeracionIA::getId, Function.identity()));
        var elementos = ids.getContent().stream().map(porId::get).filter(Objects::nonNull).map(this::detalle).toList();
        return new Pagina<>(elementos, ids.getNumber(), ids.getSize(), ids.hasNext(), ids.getTotalElements());
    }

    private EvaluacionIaDetalle detalle(EvaluacionModeracionIA e) {
        var p = e.getPublicacion(); var c = e.getComentario();
        var categorias = e.getCategorias().entrySet().stream().sorted(Map.Entry.comparingByKey()).map(fila -> {
            var valor = fila.getValue();
            return new CategoriaIaDetalle(fila.getKey(), valor.isMarcada(), valor.getPuntuacion(), valor.isAplicaTexto(), valor.isAplicaImagen());
        }).toList();
        return new EvaluacionIaDetalle(e.getId(), p.getId(), c == null ? null : c.getId(), e.getFotografiaId(),
                e.getTipo(), e.getModelo(), e.getModeloRespuesta(), e.getPolitica(), e.getEstado(), e.getDecision(), e.getMarcado(),
                e.getVersionContenido(), e.getVersionPublicacion(), p.getVersion() == e.getVersionPublicacion()
                        && (c == null ? p.getVersion() : c.getVersion()) == e.getVersionContenido(),
                e.getSolicitadaEn(), e.getIniciadaEn(), e.getEvaluadaEn(), e.getAplicadaEn(), e.getIntentos(),
                e.isReintentosAgotados(), e.getReintentarEn(), e.getUltimaFallaEn(), errorSeguro(e.getUltimoError()),
                motivoSeguro(e.getMotivoNoAplicacion()), categorias);
    }

    private static String errorSeguro(String codigo) {
        if (codigo == null) return null;
        if (Set.of("PROVEEDOR_NO_DISPONIBLE", "ENTRADA_NO_DISPONIBLE", "EVALUACION_FALLIDA", "EVALUACION_OBSOLETA",
                "INTENTOS_AGOTADOS", "CUOTA_LOCAL", "MODELO_NO_ADMITIDO", "IMAGEN_NO_ADMITIDA", "TEXTO_VACIO",
                "OPENAI_RED_O_TIMEOUT", "OPENAI_RESPUESTA_INVALIDA", "OPENAI_MODALIDAD_AUSENTE").contains(codigo)
                || codigo.matches("OPENAI_HTTP_[1-5][0-9]{2}")) return codigo;
        return "ERROR_NO_CLASIFICADO";
    }
    private static String motivoSeguro(String codigo) {
        return codigo == null ? null : "RESOLUCION_ADMIN_VIGENTE".equals(codigo) ? codigo : "ACCION_NO_APLICADA";
    }
    private static void exigirAdmin(LoginRespuesta actor) {
        PropiedadPublicacionService.exigirAutenticado(actor);
        if (!"ADMIN".equals(actor.rol())) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Solo ADMIN puede consultar moderación.");
    }
}
