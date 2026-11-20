package com.seatour.seatour.dto;

import com.seatour.seatour.model.ZonaMaritima;
import com.seatour.seatour.service.CriteriosMarinos;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

/** Contrato informativo; no representa un estado operativo de la salida. */
public record EvaluacionMeteorologicaRespuesta(
        Long salidaId, Long tourId, ActividadMaritimaRespuesta actividadMaritima, ZonaMaritima zonaMaritima,
        LocalDate fecha, LocalTime horaSalida, Integer duracionMinutos, MejorOpcionRespuesta.Ventana ventana,
        PerfilAplicado perfil, Clasificacion clasificacion, List<String> motivos,
        List<Medicion> mediciones, MejorOpcionRespuesta.Condiciones datos, Instant evaluadoEn, String alcance) {

    public enum Clasificacion { ORIENTATIVA_IDEAL, ORIENTATIVA_FAVORABLE, MENOS_FAVORABLE, INDETERMINADA }

    public record PerfilAplicado(String codigo, boolean criteriosEspecificos,
            String fundamento, CriteriosMarinos.Bandas criterios) {}

    public record Medicion(String variable, Double valor, String unidad, String comparacion,
            double referenciaIdeal, double referenciaFavorable, String resultado) {}
}
