package com.seatour.seatour.dto;

import com.seatour.seatour.model.EstadoReserva;
import com.seatour.seatour.model.EstadoSalida;
import java.time.*;

/** Lista explícita de datos públicos; nunca serializar Reserva, Cliente o Comprobante. */
public record ConsultaReservaPublicaRespuesta(String tour, LocalDate fecha, LocalTime horaSalida,
        String embarcacion, int pasajeros, EstadoReserva estadoReserva, EstadoSalida estadoSalida,
        Instant consultadaEn) {}
