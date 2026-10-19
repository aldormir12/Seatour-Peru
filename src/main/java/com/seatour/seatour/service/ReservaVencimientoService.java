package com.seatour.seatour.service;

import com.seatour.seatour.model.*;
import com.seatour.seatour.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import java.time.*;

@Service
public class ReservaVencimientoService {
    private final ReservaRepository reservas;
    private final SalidaProgramadaRepository salidas;
    private final PagoRepository pagos;
    private final NotificacionService notificaciones;
    private final TransactionTemplate transaccion;

    public ReservaVencimientoService(ReservaRepository reservas, SalidaProgramadaRepository salidas,
            PagoRepository pagos, NotificacionService notificaciones, PlatformTransactionManager gestor) {
        this.reservas = reservas; this.salidas = salidas; this.pagos = pagos; this.notificaciones = notificaciones;
        transaccion = new TransactionTemplate(gestor);
        transaccion.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    public java.util.List<Long> candidatas() {
        var ahora = Instant.now();
        var lima = ahora.atZone(ZoneId.of("America/Lima"));
        return reservas.pendientesParaVencimiento(ahora, lima.toLocalDate(), lima.toLocalTime());
    }

    public void depurar() { for (Long id : candidatas()) expirar(id); }

    public void expirar(Long id) {
        // El orden coincide con pago y cancelación: salida -> reserva -> usuario del aviso.
        transaccion.executeWithoutResult(estado -> {
            var salidaId = reservas.buscarSalidaId(id).orElse(null);
            if (salidaId == null) return;
            if (salidas.bloquearPorId(salidaId).isEmpty()) return;
            reservas.bloquearPorId(id).ifPresent(this::expirarBloqueada);
        });
    }

    /** El llamador debe conservar bloqueadas salida y reserva durante su transacción. */
    public boolean expirarBloqueada(Reserva reserva) {
        if (reserva.perteneceAPlan() || reserva.getEstado() != EstadoReserva.PENDIENTE
                || pagos.existsByReservaIdAndEstado(reserva.getId(), EstadoPago.APROBADO)) return false;
        reserva.inicializarVencimiento();
        if (Instant.now().isBefore(reserva.getVenceEn())) return false;
        var salida = reserva.getSalida();
        if (reserva.getPasajeros() <= 0) throw new IllegalStateException("Cantidad de pasajeros no valida para expirar");
        salida.setCuposDisponibles(Math.addExact(salida.getCuposDisponibles(), reserva.getPasajeros()));
        reserva.vencer();
        reservas.saveAndFlush(reserva);
        notificaciones.generar(reserva.getCliente().getId(), "RESERVA_CANCELADA:" + reserva.getId(),
                "RESERVA_CANCELADA", "Reserva vencida",
                "Tu reserva #" + reserva.getId() + " venció sin completar el pago. Sus cupos están disponibles nuevamente.");
        return true;
    }
}
