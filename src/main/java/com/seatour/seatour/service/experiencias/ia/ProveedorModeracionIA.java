package com.seatour.seatour.service.experiencias.ia;

import java.util.Map;

/** Puerto interno. No implica SDK, HTTP, credenciales ni una respuesta simulada de aprobación. */
public interface ProveedorModeracionIA {
    enum Entrada { TEXTO, IMAGEN }
    record Solicitud(String modelo, Entrada tipo, String texto, byte[] imagen, String tipoMime) {}
    record Categoria(boolean marcada, double puntuacion, boolean aplicaTexto, boolean aplicaImagen) {}
    record Resultado(String modeloRespuesta, boolean marcado, Map<String, Categoria> categorias) {
        public Resultado { categorias = categorias == null ? null : Map.copyOf(categorias); }
    }
    boolean disponible();
    Resultado evaluar(Solicitud solicitud);
}
