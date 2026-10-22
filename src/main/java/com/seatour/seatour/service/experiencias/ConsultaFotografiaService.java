package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.dto.experiencias.FotografiaRespuesta;
import com.seatour.seatour.model.experiencias.FotografiaExperiencia;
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
    public ConsultaFotografiaService(PublicacionExperienciaRepository publicaciones,
            FotografiaExperienciaRepository fotos, AlmacenFotografiaExperiencia almacen) {
        this.publicaciones = publicaciones; this.fotos = fotos; this.almacen = almacen;
    }
    public ResponseEntity<byte[]> leer(Long id, Long fotoId) {
        PropiedadPublicacionService.validarId(id);
        PropiedadPublicacionService.validarId(fotoId);
        publicaciones.findByIdAndEliminadaEnIsNullAndOcultaFalse(id)
                .orElseThrow(PropiedadPublicacionService::noEncontrada);
        var foto = fotos.findByIdAndPublicacion_Id(fotoId, id).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Fotografía no encontrada"));
        return respuesta(foto);
    }

    public List<FotografiaRespuesta> listarAdmin(Long id, LoginRespuesta actor) {
        exigirAdmin(actor);
        PropiedadPublicacionService.validarId(id);
        if (!publicaciones.existsById(id)) throw PropiedadPublicacionService.noEncontrada();
        return fotos.findByPublicacion_IdOrderByPosicionAsc(id).stream().map(f ->
                new FotografiaRespuesta(f.getId(), f.getPosicion(), "/api/admin/experiencias/" + id + "/fotos/" + f.getId())).toList();
    }

    public ResponseEntity<byte[]> leerAdmin(Long id, Long fotoId, LoginRespuesta actor) {
        exigirAdmin(actor);
        PropiedadPublicacionService.validarId(id);
        PropiedadPublicacionService.validarId(fotoId);
        var foto = fotos.findByIdAndPublicacion_Id(fotoId, id).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Fotografía no encontrada"));
        return respuesta(foto);
    }

    private static void exigirAdmin(LoginRespuesta actor) {
        PropiedadPublicacionService.exigirAutenticado(actor);
        if (!"ADMIN".equals(actor.rol())) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Solo ADMIN puede consultar fotografías ocultas.");
    }

    private ResponseEntity<byte[]> respuesta(FotografiaExperiencia foto) {
        try {
            byte[] contenido = almacen.leer(foto.getArchivo()).getContentAsByteArray();
            MediaType tipo = foto.getArchivo().endsWith(".png") ? MediaType.IMAGE_PNG
                    : foto.getArchivo().endsWith(".webp") ? MediaType.parseMediaType("image/webp") : MediaType.IMAGE_JPEG;
            return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                    .header("X-Content-Type-Options", "nosniff").contentType(tipo).body(contenido);
        } catch (IOException error) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Fotografía no disponible");
        }
    }
}
