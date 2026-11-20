package com.seatour.seatour.controller;

import com.seatour.seatour.dto.AvisoMeteorologico;
import com.seatour.seatour.security.UsuarioPrincipal;
import com.seatour.seatour.service.AvisoMeteorologicoService;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/salidas/{salidaId}/evaluacion-meteorologica")
public class AvisoMeteorologicoController {
    private final AvisoMeteorologicoService avisos;
    public AvisoMeteorologicoController(AvisoMeteorologicoService avisos) { this.avisos = avisos; }

    @GetMapping("/destinatarios")
    public ResponseEntity<AvisoMeteorologico.Destinatarios> destinatarios(@PathVariable Long salidaId,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(avisos.destinatarios(salidaId, actor.datos()));
    }

    @PostMapping("/actualizar-con-avisos")
    public ResponseEntity<AvisoMeteorologico.Resultado> actualizar(@PathVariable Long salidaId,
            @Valid @RequestBody AvisoMeteorologico.Solicitud solicitud, @AuthenticationPrincipal UsuarioPrincipal actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(avisos.actualizar(salidaId, solicitud, actor.datos()));
    }
}
