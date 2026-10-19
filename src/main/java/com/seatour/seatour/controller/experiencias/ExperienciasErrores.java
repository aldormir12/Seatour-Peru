package com.seatour.seatour.controller.experiencias;

import org.springframework.core.annotation.Order;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

/** Traducciones exclusivas del módulo, sin cambiar los errores de otras funcionalidades. */
@Order(0)
@RestControllerAdvice(basePackageClasses = PublicacionExperienciaController.class)
public class ExperienciasErrores {
    @ExceptionHandler(com.seatour.seatour.service.experiencias.LenguajeOfensivoException.class)
    public ProblemDetail lenguajeOfensivo(com.seatour.seatour.service.experiencias.LenguajeOfensivoException error) {
        var respuesta = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, error.getMessage());
        respuesta.setProperty("codigo", "LENGUAJE_OFENSIVO");
        return respuesta;
    }
    @ExceptionHandler(OptimisticLockingFailureException.class)
    public ProblemDetail versionDesactualizada() {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
                "El contenido cambió. Vuelve a consultarlo antes de editar");
    }
}
