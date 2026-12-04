package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.dto.experiencias.FotografiaAdminRespuesta;
import com.seatour.seatour.model.experiencias.*;
import com.seatour.seatour.repository.UsuarioRepository;
import com.seatour.seatour.repository.experiencias.*;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.io.IOException;
import java.util.List;

@Service
@Transactional(readOnly = true)
public class ConsultaFotografiaService {
    private final PublicacionExperienciaRepository publicaciones;
    private final FotografiaExperienciaRepository fotos;
    private final AlmacenFotografiaExperiencia almacen;
    private final EvaluacionModeracionIARepository evaluaciones;
    private final EventoModeracionExperienciaRepository eventos;
    private final IncidenteExperienciaRepository incidentes;
    private final PropiedadPublicacionService bloqueos;
    private final UsuarioRepository usuarios;
    private final HuellaContenidoExperienciaService huellas;
    public ConsultaFotografiaService(PublicacionExperienciaRepository publicaciones,
            FotografiaExperienciaRepository fotos, AlmacenFotografiaExperiencia almacen,
            EvaluacionModeracionIARepository evaluaciones, EventoModeracionExperienciaRepository eventos,
            IncidenteExperienciaRepository incidentes, PropiedadPublicacionService bloqueos,
            UsuarioRepository usuarios, HuellaContenidoExperienciaService huellas) {
        this.publicaciones = publicaciones; this.fotos = fotos; this.almacen = almacen;
        this.evaluaciones = evaluaciones; this.eventos = eventos; this.incidentes = incidentes;
        this.bloqueos = bloqueos; this.usuarios = usuarios; this.huellas = huellas;
    }
    public ResponseEntity<byte[]> leer(Long id, Long fotoId) {
        PropiedadPublicacionService.validarId(id);
        PropiedadPublicacionService.validarId(fotoId);
        publicaciones.findByIdAndEliminadaEnIsNullAndOcultaFalse(id)
                .orElseThrow(PropiedadPublicacionService::noEncontrada);
        var foto = fotos.findByIdAndPublicacion_Id(fotoId, id).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Fotografía no encontrada"));
        return respuesta(foto, false, true);
    }

    public List<FotografiaAdminRespuesta> listarAdmin(Long id, LoginRespuesta actor) {
        exigirAdmin(actor);
        PropiedadPublicacionService.validarId(id);
        if (!publicaciones.existsById(id)) throw PropiedadPublicacionService.noEncontrada();
        return fotos.findByPublicacion_IdOrderByPosicionAsc(id).stream().map(f ->
                new FotografiaAdminRespuesta(f.getId(), f.getPosicion(), "/api/admin/experiencias/" + id + "/fotos/" + f.getId(), protegida(f))).toList();
    }

    public ResponseEntity<byte[]> leerAdmin(Long id, Long fotoId, LoginRespuesta actor) {
        exigirAdmin(actor);
        PropiedadPublicacionService.validarId(id);
        PropiedadPublicacionService.validarId(fotoId);
        var foto = fotos.findByIdAndPublicacion_Id(fotoId, id).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Fotografía no encontrada"));
        return respuesta(foto, protegida(foto));
    }

    private boolean protegida(FotografiaExperiencia foto) {
        // Una evaluación antigua o de otra fotografía no puede ocultar una foto aprobada.
        // APROBADO puede conservar flagged=true por violencia no gráfica: no usar el flag global.
        return evaluaciones.findFirstByPublicacion_IdAndFotografiaIdAndArchivoImagenAndTipoOrderByIdDesc(
                foto.getPublicacion().getId(), foto.getId(), foto.getArchivo(), EvaluacionModeracionIA.Tipo.IMAGEN)
                .map(e -> e.getEstado() != EvaluacionModeracionIA.Estado.COMPLETADA
                        || e.getDecision() != EvaluacionModeracionIA.Decision.APROBADO)
                .orElse(false);
    }

    @Transactional
    public ResponseEntity<byte[]> revelarAdmin(Long id, Long fotoId, LoginRespuesta actor) {
        exigirAdmin(actor);
        PropiedadPublicacionService.validarId(fotoId);
        var p = bloqueos.bloquear(id);
        var foto = fotos.findByIdAndPublicacion_Id(fotoId, id).orElseThrow(PropiedadPublicacionService::noEncontrada);
        var respuesta = respuesta(foto);
        var incidente = incidentes.findByPublicacion_IdAndComentarioIsNull(id).orElse(null);
        eventos.saveAndFlush(new EventoModeracionExperiencia(p, null, incidente, usuarios.getReferenceById(actor.id()),
                EventoModeracionExperiencia.Origen.ADMIN, EventoModeracionExperiencia.Accion.EVIDENCIA_REVELADA,
                incidente == null ? null : incidente.getEstado(), "Visualización explícita del original de fotografía #" + fotoId,
                "Evidencia visual consultada; no modifica sanción, visibilidad ni resolución.", huellas.calcular(p, null),
                p.getVersion(), p.isOculta(), p.isOculta()));
        // Si falla la auditoría, la transacción falla y no se entrega el cuerpo al controlador.
        return respuesta;
    }

    private static void exigirAdmin(LoginRespuesta actor) {
        PropiedadPublicacionService.exigirAutenticado(actor);
        if (!"ADMIN".equals(actor.rol())) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Solo ADMIN puede consultar fotografías ocultas.");
    }

    private ResponseEntity<byte[]> respuesta(FotografiaExperiencia foto) {
        return respuesta(foto, false);
    }
    private ResponseEntity<byte[]> respuesta(FotografiaExperiencia foto, boolean protegida) {
        return respuesta(foto, protegida, false);
    }
    private ResponseEntity<byte[]> respuesta(FotografiaExperiencia foto, boolean protegida, boolean web) {
        try {
            var recurso = web && !protegida ? almacen.leerWeb(foto.getArchivo()) : almacen.leer(foto.getArchivo());
            byte[] contenido = recurso.getContentAsByteArray();
            if (protegida) contenido = PreviaFotografiaModerada.pixelar(contenido);
            String archivo = web ? recurso.getFilename() : foto.getArchivo();
            MediaType tipo = archivo != null && archivo.endsWith(".png") ? MediaType.IMAGE_PNG
                    : archivo != null && archivo.endsWith(".webp") ? MediaType.parseMediaType("image/webp") : MediaType.IMAGE_JPEG;
            if (protegida) tipo = MediaType.IMAGE_PNG;
            return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                    .header("X-Content-Type-Options", "nosniff").contentType(tipo).body(contenido);
        } catch (IOException error) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Fotografía no disponible");
        }
    }
}
