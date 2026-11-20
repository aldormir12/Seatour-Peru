package com.seatour.seatour.repository;

import com.seatour.seatour.model.Reserva;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.util.*;

public interface ReservaRepository extends JpaRepository<Reserva, Long> {
    @Query("""
            select r.id from Reserva r where r.cliente.id = :clienteId
              and r.estado = com.seatour.seatour.model.EstadoReserva.CONFIRMADA
              and r.salida.estado = com.seatour.seatour.model.EstadoSalida.COMPLETADA
              and not exists (select p.id from PublicacionExperiencia p
                              where p.reserva = r and p.eliminadaEn is null)
            """)
    List<Long> idsDisponiblesParaExperiencia(@Param("clienteId") Long clienteId);

    @Query("""
            select r.id from Reserva r where r.estado = com.seatour.seatour.model.EstadoReserva.PENDIENTE
              and r.planOperacionId is null
              and not exists (select p.id from Pago p where p.reserva = r and p.estado = com.seatour.seatour.model.EstadoPago.APROBADO)
              and (r.venceEn is null or r.venceEn <= :ahora or r.salida.fecha < :fecha
                   or (r.salida.fecha = :fecha and r.salida.horaSalida <= :hora))
            order by r.salida.id, r.id
            """)
    List<Long> pendientesParaVencimiento(@Param("ahora") java.time.Instant ahora,
            @Param("fecha") java.time.LocalDate fecha, @Param("hora") java.time.LocalTime hora);

    boolean existsBySalidaIdAndEstadoIn(Long salidaId, java.util.Collection<com.seatour.seatour.model.EstadoReserva> estados);
    boolean existsByClienteIdAndSalidaIdAndEstadoIn(Long clienteId, Long salidaId, java.util.Collection<com.seatour.seatour.model.EstadoReserva> estados);
    List<Reserva> findByClienteIdAndPlanOperacionIdOrderByIdAsc(Long clienteId, String planOperacionId);
    @EntityGraph(attributePaths = {"salida", "salida.tour"})
    List<Reserva> findByCreadaEnGreaterThanEqualAndCreadaEnLessThan(java.time.Instant desde, java.time.Instant hasta);

    @Query("""
            select r.salida.id, sum(r.pasajeros) from Reserva r
            where r.salida.fecha between :desde and :hasta and r.estado <> :cancelada
            group by r.salida.id
            """)
    List<Object[]> pasajerosPorSalidaEnPeriodo(@Param("desde") java.time.LocalDate desde,
            @Param("hasta") java.time.LocalDate hasta,
            @Param("cancelada") com.seatour.seatour.model.EstadoReserva cancelada);
    List<Reserva> findBySalida_Operador_IdOrderByCreadaEnDescIdDesc(Long operadorId);
    List<Reserva> findByClienteIdOrderByCreadaEnDescIdDesc(Long clienteId);
    List<Reserva> findAllByOrderByCreadaEnDescIdDesc();
    boolean existsBySalidaId(Long salidaId);
    List<Reserva> findBySalidaIdOrderByIdAsc(Long salidaId);

    @Query("select coalesce(sum(r.pasajeros), 0) from Reserva r where r.salida.id = :salidaId and r.estado <> :cancelada")
    long pasajerosActivos(@Param("salidaId") Long salidaId,
            @Param("cancelada") com.seatour.seatour.model.EstadoReserva cancelada);

    @Query("select r.salida.id from Reserva r where r.id = :id")
    Optional<Long> buscarSalidaId(@Param("id") Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from Reserva r where r.id = :id")
    Optional<Reserva> bloquearPorId(@Param("id") Long id);
}
