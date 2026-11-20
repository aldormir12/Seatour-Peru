package com.seatour.seatour.controller;

import com.seatour.seatour.dto.EvaluacionMeteorologicaRespuesta;
import com.seatour.seatour.security.UsuarioPrincipal;
import com.seatour.seatour.service.EvaluacionMeteorologicaService;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.format.annotation.DateTimeFormat;
import java.time.LocalDate;
import java.time.LocalTime;

@RestController
public class EvaluacionMeteorologicaController {
    private final EvaluacionMeteorologicaService evaluaciones;

    public EvaluacionMeteorologicaController(EvaluacionMeteorologicaService evaluaciones) {
        this.evaluaciones = evaluaciones;
    }

    @GetMapping("/api/salidas/{salidaId}/evaluacion-meteorologica")
    public ResponseEntity<EvaluacionMeteorologicaRespuesta> consultar(@PathVariable Long salidaId,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(evaluaciones.consultar(salidaId, actor == null ? null : actor.datos()));
    }

    @GetMapping("/api/admin/salidas/evaluacion-meteorologica/previsualizacion")
    public ResponseEntity<EvaluacionMeteorologicaRespuesta> previsualizar(
            @RequestParam Long tourId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fecha,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.TIME) LocalTime horaSalida,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(evaluaciones.previsualizar(tourId, fecha, horaSalida, actor == null ? null : actor.datos()));
    }
}
