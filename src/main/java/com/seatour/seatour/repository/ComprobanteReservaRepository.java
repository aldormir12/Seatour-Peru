package com.seatour.seatour.repository;

import com.seatour.seatour.model.ComprobanteReserva;
import com.seatour.seatour.dto.ConsultaReservaPublicaRespuesta;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.time.Instant;
import java.util.*;

public interface ComprobanteReservaRepository extends JpaRepository<ComprobanteReserva, Long> {
    boolean existsByReservaId(Long reservaId);
    Optional<ComprobanteReserva> findByCodigo(String codigo);
    // Solo columnas públicas actuales; no cargar HTML, QR, destinatario ni datos del cliente.
    @Query("select new com.seatour.seatour.dto.ConsultaReservaPublicaRespuesta("
            + "t.nombre, s.fecha, s.horaSalida, e.nombre, r.pasajeros, r.estado, s.estado, :consultada) "
            + "from ComprobanteReserva c join c.reserva r join r.salida s join s.tour t join s.embarcacion e "
            + "where c.codigo = :codigo")
    Optional<ConsultaReservaPublicaRespuesta> consultarPublica(@Param("codigo") String codigo,
            @Param("consultada") Instant consultada);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from ComprobanteReserva c where c.enviadoEn is null and c.omitidoEn is null and c.proximoIntento <= :ahora order by c.id")
    List<ComprobanteReserva> pendientes(@Param("ahora") Instant ahora, Pageable pagina);
}
