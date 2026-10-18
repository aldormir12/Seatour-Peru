package com.seatour.seatour.controller.experiencias;

import com.seatour.seatour.dto.experiencias.MeGustaRespuesta;
import com.seatour.seatour.security.UsuarioPrincipal;
import com.seatour.seatour.service.experiencias.MeGustaExperienciaService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/experiencias/{id}/me-gusta")
public class MeGustaExperienciaController {
    private final MeGustaExperienciaService meGusta;
    public MeGustaExperienciaController(MeGustaExperienciaService meGusta) { this.meGusta = meGusta; }
    @PutMapping
    public MeGustaRespuesta dar(@PathVariable Long id, @AuthenticationPrincipal UsuarioPrincipal actor) {
        return meGusta.cambiar(id, true, actor == null ? null : actor.datos());
    }
    @DeleteMapping
    public MeGustaRespuesta quitar(@PathVariable Long id, @AuthenticationPrincipal UsuarioPrincipal actor) {
        return meGusta.cambiar(id, false, actor == null ? null : actor.datos());
    }
}
