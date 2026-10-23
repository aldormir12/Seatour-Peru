package com.seatour.seatour.controller;

import com.seatour.seatour.dto.ConsultaReservaPublicaRespuesta;
import com.seatour.seatour.service.ComprobanteReservaService;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/publico/reservas/consulta")
public class ConsultaReservaPublicaController {
    private final ComprobanteReservaService comprobantes;
    public ConsultaReservaPublicaController(ComprobanteReservaService comprobantes) {
        this.comprobantes = comprobantes;
    }
    @GetMapping
    public ResponseEntity<ConsultaReservaPublicaRespuesta> consultar(
            @RequestHeader(value = "X-Reserva-Codigo", required = false) String codigo) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .header("Referrer-Policy", "no-referrer").header("X-Robots-Tag", "noindex, nofollow")
                .body(comprobantes.consultarPublica(codigo));
    }
}
