package com.seatour.seatour.controller.experiencias;

import org.springframework.core.annotation.Order;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

/** Traducciones exclusivas del módulo, sin cambiar los errores de otras funcionalidades. */
@Order(0)
@RestControllerAdvice(basePackageClasses = PublicacionExperienciaController.class)
public class ExperienciasErrores {
    @ExceptionHandler(PessimisticLockingFailureException.class)
    public ProblemDetail contenidoEnActualizacion() {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
                "El contenido está siendo actualizado. Vuelve a consultarlo antes de continuar.");
    }
    @ExceptionHandler(OptimisticLockingFailureException.class)
    public ProblemDetail versionDesactualizada() {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
                "El contenido cambió. Vuelve a consultarlo antes de editar");
    }
}
