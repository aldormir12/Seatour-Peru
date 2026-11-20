package com.seatour.seatour.controller;

import com.seatour.seatour.dto.DisponibilidadRecursosRespuesta;
import com.seatour.seatour.service.SalidaProgramadaService;
import java.time.LocalDate;
import java.time.LocalTime;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Consulta administrativa sin altas, bloqueos ni depuración de reservas. */
@RestController
@RequestMapping("/api/admin/salidas/disponibilidad")
public class DisponibilidadRecursosController {
    private final SalidaProgramadaService salidas;

    public DisponibilidadRecursosController(SalidaProgramadaService salidas) {
        this.salidas = salidas;
    }

    @GetMapping
    public DisponibilidadRecursosRespuesta consultar(
            @RequestParam Long tourId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fecha,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.TIME) LocalTime horaSalida) {
        return salidas.consultarDisponibilidad(tourId, fecha, horaSalida);
    }
}
