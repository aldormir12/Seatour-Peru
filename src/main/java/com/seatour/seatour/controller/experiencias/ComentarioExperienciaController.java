package com.seatour.seatour.controller.experiencias;

import com.seatour.seatour.dto.experiencias.*;
import com.seatour.seatour.security.UsuarioPrincipal;
import com.seatour.seatour.service.experiencias.ComentarioExperienciaService;
import jakarta.validation.Valid;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.net.URI;

@RestController
@RequestMapping("/api/experiencias/{id}/comentarios")
public class ComentarioExperienciaController {
    private final ComentarioExperienciaService comentarios;
    public ComentarioExperienciaController(ComentarioExperienciaService comentarios) { this.comentarios = comentarios; }
    @GetMapping
    public ResponseEntity<ComentariosPagina> listar(@PathVariable Long id,
            @RequestParam(defaultValue = "0") int pagina, @RequestParam(defaultValue = "20") int tamanio, @RequestParam(required = false) Long principalId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(comentarios.listar(id, pagina, tamanio, principalId));
    }
    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<ComentarioRespuesta> crear(@PathVariable Long id,
            @Valid @RequestBody ComentarioSolicitud datos, @AuthenticationPrincipal UsuarioPrincipal actor) {
        var respuesta = comentarios.crear(id, datos, actor == null ? null : actor.datos());
        return ResponseEntity.created(URI.create("/api/experiencias/" + id + "/comentarios#comentario-" + respuesta.id())).body(respuesta);
    }
    @PutMapping(value = "/{comentarioId}", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ComentarioRespuesta editar(@PathVariable Long id, @PathVariable Long comentarioId,
            @Valid @RequestBody ComentarioEdicion datos, @AuthenticationPrincipal UsuarioPrincipal actor) {
        return comentarios.editar(id, comentarioId, datos, actor == null ? null : actor.datos());
    }
    @DeleteMapping("/{comentarioId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void eliminar(@PathVariable Long id, @PathVariable Long comentarioId,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        comentarios.eliminar(id, comentarioId, actor == null ? null : actor.datos());
    }
}
