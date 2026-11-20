package com.seatour.seatour.controller.experiencias;

import com.seatour.seatour.dto.experiencias.EstadoPreventivoRespuesta;
import com.seatour.seatour.security.UsuarioPrincipal;
import com.seatour.seatour.service.experiencias.EstadoPreventivoConsultaService;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/experiencias")
public class EstadoPreventivoController {
    private final EstadoPreventivoConsultaService consultas;
    public EstadoPreventivoController(EstadoPreventivoConsultaService consultas) { this.consultas = consultas; }
    @GetMapping({"/{id}/estado-publicacion", "/{id}/comentarios/{comentarioId}/estado-publicacion"})
    public ResponseEntity<EstadoPreventivoRespuesta> estado(@PathVariable Long id,
            @PathVariable(required = false) Long comentarioId, @AuthenticationPrincipal UsuarioPrincipal actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(consultas.consultar(id, comentarioId, actor == null ? null : actor.datos()));
    }
}
