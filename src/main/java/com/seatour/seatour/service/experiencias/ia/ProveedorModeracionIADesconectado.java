package com.seatour.seatour.service.experiencias.ia;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(prefix = "seatour.experiencias.moderacion-ia", name = "proveedor",
        havingValue = "desconectado")
public class ProveedorModeracionIADesconectado implements ProveedorModeracionIA {
    @Override public boolean disponible() { return false; }
    @Override public Resultado evaluar(Solicitud solicitud) {
        throw new IllegalStateException("Proveedor de moderación IA no conectado");
    }
}
