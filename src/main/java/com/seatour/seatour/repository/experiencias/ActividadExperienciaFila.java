package com.seatour.seatour.repository.experiencias;

import java.time.Instant;

public interface ActividadExperienciaFila {
    Long getId();
    String getTipo();
    Instant getFecha();
    Long getPublicacionId();
    String getExtracto();
}
