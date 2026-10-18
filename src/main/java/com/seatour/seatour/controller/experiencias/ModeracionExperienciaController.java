package com.seatour.seatour.controller.experiencias;

import com.seatour.seatour.dto.experiencias.*;
import com.seatour.seatour.security.UsuarioPrincipal;
import com.seatour.seatour.service.experiencias.ModeracionExperienciaService;
import jakarta.validation.Valid;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/admin/experiencias")
public class ModeracionExperienciaController {
    private final ModeracionExperienciaService moderacion;
    public ModeracionExperienciaController(ModeracionExperienciaService moderacion) { this.moderacion = moderacion; }
    @GetMapping
    public ResponseEntity<List<PublicacionModeracionRespuesta>> listar(
            @RequestParam(defaultValue = "0") int pagina, @RequestParam(defaultValue = "20") int tamanio,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(moderacion.listar(pagina, tamanio, actor == null ? null : actor.datos()));
    }
    @GetMapping("/{id}/comentarios")
    public ResponseEntity<List<ComentarioModeracionRespuesta>> comentarios(@PathVariable Long id,
            @RequestParam(defaultValue = "0") int pagina, @RequestParam(defaultValue = "20") int tamanio,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(moderacion.listarComentarios(id, pagina, tamanio, actor == null ? null : actor.datos()));
    }
    @PatchMapping(value = "/{id}/moderacion", consumes = MediaType.APPLICATION_JSON_VALUE)
    public PublicacionModeracionRespuesta publicacion(@PathVariable Long id,
            @Valid @RequestBody ModeracionSolicitud datos, @AuthenticationPrincipal UsuarioPrincipal actor) {
        return moderacion.publicacion(id, datos, actor == null ? null : actor.datos());
    }
    @PatchMapping(value = "/{id}/comentarios/{comentarioId}/moderacion", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ComentarioModeracionRespuesta comentario(@PathVariable Long id, @PathVariable Long comentarioId,
            @Valid @RequestBody ModeracionSolicitud datos, @AuthenticationPrincipal UsuarioPrincipal actor) {
        return moderacion.comentario(id, comentarioId, datos, actor == null ? null : actor.datos());
    }
}
