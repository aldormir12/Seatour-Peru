package com.seatour.seatour.service;

import com.seatour.seatour.dto.*;
import com.seatour.seatour.model.EstadoReserva;
import org.springframework.stereotype.Service;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Orquesta el pago individual sin modificar el procesador compartido con los planes. */
@Service
public class PagoPendienteService {
    private final ReservaService reservas;
    private final ReservaVencimientoService vencimientos;
    private final PagoService pagos;
    private final TransactionTemplate transaccion;
    public PagoPendienteService(ReservaService reservas, ReservaVencimientoService vencimientos,
            PagoService pagos, PlatformTransactionManager gestor) {
        this.reservas = reservas; this.vencimientos = vencimientos; this.pagos = pagos;
        transaccion = new TransactionTemplate(gestor);
        transaccion.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }
    public PagoRespuesta pagar(Long id, PagoSolicitud datos, LoginRespuesta actor) {
        var resultado = transaccion.execute(estado -> {
            var reserva = reservas.bloquearParaPago(id, actor);
            // Devolver null permite confirmar la cancelación antes de comunicar el conflicto.
            if (vencimientos.expirarBloqueada(reserva) || reserva.isVencida()) return null;
            if (reserva.getEstado() != EstadoReserva.PENDIENTE)
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Solo se pueden pagar reservas pendientes");
            return pagos.pagar(id, datos, actor);
        });
        if (resultado == null)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "La reserva venció. Sus cupos ya fueron liberados");
        return resultado;
    }
}
