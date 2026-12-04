package com.seatour.seatour.controller;

import com.seatour.seatour.service.ImagenEmbarcacionService;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import java.util.Map;

@RestController
public class ImagenEmbarcacionController {
    private final ImagenEmbarcacionService imagenes;
    public ImagenEmbarcacionController(ImagenEmbarcacionService imagenes) { this.imagenes = imagenes; }

    @PostMapping(value = "/api/admin/embarcaciones/imagen", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, String> subir(@RequestParam("archivo") MultipartFile archivo) {
        return Map.of("imagenUrl", imagenes.guardar(archivo));
    }

    @GetMapping("/api/embarcaciones/imagenes/{nombre}")
    public ResponseEntity<Resource> mostrar(@PathVariable String nombre,
            @RequestParam(defaultValue = "false") boolean original) {
        Resource recurso = original ? imagenes.leer(nombre) : imagenes.leerWeb(nombre);
        String archivo = recurso.getFilename();
        String tipo = archivo != null && archivo.endsWith(".png") ? "image/png"
                : archivo != null && archivo.endsWith(".webp") ? "image/webp" : "image/jpeg";
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(tipo)).body(recurso);
    }
}
