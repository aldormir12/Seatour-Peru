package com.seatour.seatour.service;

import java.util.List;

/** Solo se atiende después del commit: un lote revertido nunca genera avisos. */
public record SalidasDemoModificadas(List<Long> ids) {
    public SalidasDemoModificadas { ids = List.copyOf(ids); }
}
