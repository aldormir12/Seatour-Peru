package com.seatour.seatour.controller;

import com.seatour.seatour.controller.experiencias.PublicacionExperienciaController;
import com.seatour.seatour.service.experiencias.LenguajeOfensivoException;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@Order(-1)
@RestControllerAdvice(basePackageClasses = PublicacionExperienciaController.class,
        assignableTypes = ResenaController.class)
public class LenguajeOfensivoErrores {
    @ExceptionHandler(LenguajeOfensivoException.class)
    public ProblemDetail lenguajeOfensivo(LenguajeOfensivoException error) {
        var respuesta = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, error.getMessage());
        respuesta.setProperty("codigo", "LENGUAJE_OFENSIVO");
        return respuesta;
    }
}
