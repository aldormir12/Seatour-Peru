package com.seatour.seatour.controller;

import com.seatour.seatour.security.UsuarioPrincipal;
import com.seatour.seatour.service.ModoDemoService;
import com.seatour.seatour.service.SimulacionMeteorologicaService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/modo-demo")
public class ModoDemoController {
    private final ModoDemoService modo;
    private final SimulacionMeteorologicaService simulacion;
    public ModoDemoController(ModoDemoService modo, SimulacionMeteorologicaService simulacion) {
        this.modo = modo; this.simulacion = simulacion;
    }
    public record Estado(boolean activo, SimulacionMeteorologicaService.Estado simulacionMeteorologica) {}
    public record Cambio(@NotNull Boolean activo) {}
    @GetMapping
    public Estado consultar() {
        var acceso = modo.bloqueoAcciones();
        acceso.lock();
        try { return new Estado(modo.activo(), simulacion.estado()); }
        finally { acceso.unlock(); }
    }
    @PutMapping
    public Estado cambiar(@Valid @RequestBody Cambio datos,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        modo.cambiar(datos.activo(), actor == null ? null : actor.datos());
        return consultar();
    }

    @PutMapping("/meteorologia")
    public Estado cambiarSimulacion(@Valid @RequestBody Cambio datos,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        simulacion.cambiar(datos.activo(), actor == null ? null : actor.datos());
        return consultar();
    }
}
