package com.seatour.seatour.dto;

import com.seatour.seatour.model.ActividadMaritima;

public record ActividadMaritimaRespuesta(String codigo, String nombre, boolean activo) {
    public static ActividadMaritimaRespuesta desde(ActividadMaritima actividad) {
        return actividad == null ? null : new ActividadMaritimaRespuesta(
                actividad.getCodigo(), actividad.getNombre(), actividad.isActivo());
    }
}
