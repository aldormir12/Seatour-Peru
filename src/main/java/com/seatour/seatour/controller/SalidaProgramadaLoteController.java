package com.seatour.seatour.controller;

import com.seatour.seatour.dto.SalidaProgramadaLote;
import com.seatour.seatour.dto.SalidaProgramadaLote.ErrorFila;
import com.seatour.seatour.dto.SalidaProgramadaLote.ErrorRespuesta;
import com.seatour.seatour.service.SalidaLoteException;
import com.seatour.seatour.service.SalidaProgramadaService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** Creación de lotes protegida por la regla ADMIN existente de salidas. */
@RestController
@RequestMapping("/api/salidas/lote")
public class SalidaProgramadaLoteController {
    private static final Pattern FILA = Pattern.compile("^salidas\\[(\\d+)](?:\\..*)?$");
    private final SalidaProgramadaService salidas;

    public SalidaProgramadaLoteController(SalidaProgramadaService salidas) { this.salidas = salidas; }

    @PostMapping
    public ResponseEntity<SalidaProgramadaLote.Resultado> crear(@Valid @RequestBody SalidaProgramadaLote datos) {
        var creadas = salidas.crearLote(datos);
        return ResponseEntity.status(HttpStatus.CREATED).body(new SalidaProgramadaLote.Resultado(
                creadas.stream().map(s -> s.getId()).toList(), creadas.getFirst().isEsDemo()));
    }

    @ExceptionHandler(SalidaLoteException.class)
    public ResponseEntity<ErrorRespuesta> errorFila(SalidaLoteException error) {
        return respuesta(error.estado(), List.of(new ErrorFila(error.fila(), error.getMessage())));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorRespuesta> datosInvalidos(MethodArgumentNotValidException error) {
        var errores = error.getBindingResult().getFieldErrors().stream().map(campo -> {
            var coincidencia = FILA.matcher(campo.getField());
            Integer fila = coincidencia.matches() ? Integer.parseInt(coincidencia.group(1)) + 1 : null;
            return new ErrorFila(fila, campo.getDefaultMessage());
        }).toList();
        return respuesta(HttpStatus.BAD_REQUEST, errores);
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ErrorRespuesta> datosDelLote(ResponseStatusException error) {
        String motivo = error.getStatusCode().is5xxServerError() ? "No se pudo completar la operación"
                : error.getReason() == null ? "Revisa los datos del lote" : error.getReason();
        return respuesta(HttpStatus.valueOf(error.getStatusCode().value()), List.of(new ErrorFila(null, motivo)));
    }

    private ResponseEntity<ErrorRespuesta> respuesta(HttpStatus estado, List<ErrorFila> errores) {
        return ResponseEntity.status(estado).body(new ErrorRespuesta(
                "No se guardó ninguna salida del lote. Revisa los errores e inténtalo nuevamente.", errores));
    }
}
