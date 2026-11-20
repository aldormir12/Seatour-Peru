package com.seatour.seatour.controller.experiencias;

import com.seatour.seatour.dto.experiencias.IncidentesDtos.*;
import com.seatour.seatour.security.UsuarioPrincipal;
import com.seatour.seatour.service.experiencias.IncidenteExperienciaService;
import jakarta.validation.Valid;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/experiencias/{id}")
public class DenunciaExperienciaController {
    private final IncidenteExperienciaService incidentes;
    public DenunciaExperienciaController(IncidenteExperienciaService incidentes) { this.incidentes = incidentes; }

    @PostMapping(value = "/denuncias", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<DenunciaConfirmacion> publicacion(@PathVariable Long id,
            @Valid @RequestBody DenunciaSolicitud datos, @AuthenticationPrincipal UsuarioPrincipal actor) {
        return respuesta(incidentes.denunciar(id, null, datos, actor == null ? null : actor.datos()));
    }
    @PostMapping(value = "/comentarios/{comentarioId}/denuncias", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<DenunciaConfirmacion> comentario(@PathVariable Long id, @PathVariable Long comentarioId,
            @Valid @RequestBody DenunciaSolicitud datos, @AuthenticationPrincipal UsuarioPrincipal actor) {
        return respuesta(incidentes.denunciar(id, comentarioId, datos, actor == null ? null : actor.datos()));
    }
    private static ResponseEntity<DenunciaConfirmacion> respuesta(DenunciaConfirmacion datos) {
        return ResponseEntity.status(datos.registrada() ? HttpStatus.CREATED : HttpStatus.OK)
                .cacheControl(CacheControl.noStore()).body(datos);
    }
}
