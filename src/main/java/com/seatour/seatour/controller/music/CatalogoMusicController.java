package com.seatour.seatour.controller.music;

import com.seatour.seatour.dto.music.*;
import com.seatour.seatour.service.music.CatalogoMusicService;
import jakarta.validation.constraints.*;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import java.io.IOException;
import java.util.List;

@RestController
@Validated
@RequestMapping("/api/music")
public class CatalogoMusicController {
    private final CatalogoMusicService catalogo;
    public CatalogoMusicController(CatalogoMusicService catalogo) { this.catalogo = catalogo; }

    @GetMapping("/canciones")
    public CancionesPagina buscar(@RequestParam(defaultValue = "") @Size(max = 255) String q,
            @RequestParam(required = false) @Size(max = 100) String clasificacion,
            @RequestParam(defaultValue = "0") @Min(0) @Max(100000) int pagina,
            @RequestParam(defaultValue = "20") @Min(1) @Max(50) int tamanio) {
        return catalogo.buscar(q, clasificacion, pagina, tamanio);
    }
    @GetMapping("/clasificaciones")
    public List<String> clasificaciones() { return catalogo.clasificaciones(); }
    @GetMapping("/canciones/{id}")
    public CancionRespuesta consultar(@PathVariable @Positive Long id) { return catalogo.consultar(id); }

    // Spring MVC atiende Range y HEAD sobre FileSystemResource, sin cargar el MP3 completo en memoria.
    @GetMapping("/canciones/{id}/audio")
    public ResponseEntity<Resource> audio(@PathVariable @Positive Long id) {
        return ResponseEntity.ok().contentType(MediaType.parseMediaType("audio/mpeg"))
                .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                .header("X-Content-Type-Options", "nosniff")
                .cacheControl(CacheControl.noCache()).body(catalogo.audio(id));
    }
    @RequestMapping(value = "/canciones/{id}/audio", method = RequestMethod.HEAD)
    public ResponseEntity<Void> cabeceraAudio(@PathVariable @Positive Long id) throws IOException {
        return ResponseEntity.ok().contentType(MediaType.parseMediaType("audio/mpeg"))
                .contentLength(catalogo.audio(id).contentLength())
                .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                .header("X-Content-Type-Options", "nosniff")
                .cacheControl(CacheControl.noCache()).build();
    }
    @GetMapping("/canciones/{id}/portada")
    public ResponseEntity<Resource> portada(@PathVariable @Positive Long id) {
        Resource recurso = catalogo.portada(id);
        MediaType tipo = recurso.getFilename() != null && recurso.getFilename().endsWith(".png")
                ? MediaType.IMAGE_PNG : MediaType.IMAGE_JPEG;
        return ResponseEntity.ok().contentType(tipo).header("X-Content-Type-Options", "nosniff")
                .cacheControl(CacheControl.noCache()).body(recurso);
    }
}
