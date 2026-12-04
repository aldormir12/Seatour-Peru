package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.service.ImagenTourService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import java.io.IOException;
import java.nio.file.*;
import java.util.Locale;

/** Adaptador del validador existente, con directorio exclusivo y sin cambiar el almacenamiento de tours. */
@Service
public class AlmacenFotografiaExperiencia {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(AlmacenFotografiaExperiencia.class);
    private final Path directorio;
    private final ImagenTourService imagenes;
    public AlmacenFotografiaExperiencia(
            @Value("${seatour.experiencias.imagenes.directorio:./uploads/experiencias}") String ruta) {
        directorio = Path.of(ruta).toAbsolutePath().normalize();
        imagenes = new ImagenTourService(directorio.toString());
    }
    public String guardar(MultipartFile archivo) {
        if (archivo == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selecciona una fotografía");
        String nombre = archivo.getOriginalFilename();
        String extension = nombre == null ? "" : nombre.substring(nombre.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        // JPG/PNG se decodifican por completo con ImageIO. No aceptar WebP con solo una cabecera válida.
        if (!java.util.Set.of("jpg", "jpeg", "png").contains(extension))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La fotografía debe ser JPG, JPEG o PNG");
        String url = imagenes.guardar(archivo);
        return url.substring(url.lastIndexOf('/') + 1);
    }
    public Resource leer(String archivo) { return imagenes.leer(archivo); }
    public Resource leerWeb(String archivo) { return imagenes.leerWeb(archivo); }
    public void eliminarSinFallar(String archivo) {
        if (archivo == null || !archivo.matches("[a-f0-9-]{36}\\.(jpg|png)")) return;
        try {
            Path destino = directorio.resolve(archivo).normalize();
            if (destino.startsWith(directorio)) {
                Files.deleteIfExists(destino);
                com.seatour.seatour.service.OptimizadorImagenWeb.eliminar(destino);
            }
        } catch (IOException error) {
            log.warn("No se pudo limpiar una fotografía de Experiencias: {}", archivo, error);
        }
    }
}
