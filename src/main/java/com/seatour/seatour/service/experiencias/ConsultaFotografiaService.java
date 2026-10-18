package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.repository.experiencias.*;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.io.IOException;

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
        try {
            byte[] contenido = almacen.leer(foto.getArchivo()).getContentAsByteArray();
            MediaType tipo = foto.getArchivo().endsWith(".png") ? MediaType.IMAGE_PNG : MediaType.IMAGE_JPEG;
            return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                    .header("X-Content-Type-Options", "nosniff").contentType(tipo).body(contenido);
        } catch (IOException error) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Fotografía no disponible");
        }
    }
}
