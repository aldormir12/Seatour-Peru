package com.seatour.seatour.controller;
import com.seatour.seatour.dto.*;
import com.seatour.seatour.security.UsuarioPrincipal;
import com.seatour.seatour.service.PagoPendienteService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/reservas/{reservaId}/pagos")
public class PagoController {
    private final PagoPendienteService pagos;
    public PagoController(PagoPendienteService pagos) { this.pagos = pagos; }
    @PostMapping
    public PagoRespuesta pagar(@PathVariable Long reservaId, @RequestBody PagoSolicitud datos,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        return pagos.pagar(reservaId, datos, actor.datos());
    }
}
