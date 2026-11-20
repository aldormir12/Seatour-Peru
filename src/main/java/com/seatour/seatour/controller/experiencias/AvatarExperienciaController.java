package com.seatour.seatour.controller.experiencias;

import com.seatour.seatour.repository.FotoPerfilRepository;
import com.seatour.seatour.repository.experiencias.ComentarioExperienciaRepository;
import com.seatour.seatour.repository.experiencias.PublicacionExperienciaRepository;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

/** Lectura social: solo la imagen de autores con contenido publico visible. */
@RestController
@RequestMapping("/api/experiencias/autores")
public class AvatarExperienciaController {
    private final FotoPerfilRepository fotos;
    private final PublicacionExperienciaRepository publicaciones;
    private final ComentarioExperienciaRepository comentarios;
    public AvatarExperienciaController(FotoPerfilRepository fotos, PublicacionExperienciaRepository publicaciones,
            ComentarioExperienciaRepository comentarios) {
        this.fotos = fotos; this.publicaciones = publicaciones; this.comentarios = comentarios;
    }
    @GetMapping("/{autorId}/avatar")
    @Transactional(readOnly = true)
    public ResponseEntity<byte[]> consultar(@PathVariable Long autorId) {
        if (autorId <= 0 || !(publicaciones.tieneAutorVisible(autorId) || comentarios.tieneAutorVisible(autorId))) return sinFoto();
        return fotos.findById(autorId).map(foto -> ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(foto.getTipo())).cacheControl(CacheControl.noStore())
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"avatar\"").body(foto.getContenido()))
                .orElseGet(this::sinFoto);
    }
    private ResponseEntity<byte[]> sinFoto() { return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build(); }
}
