package com.seatour.seatour.repository.experiencias;

import com.seatour.seatour.model.experiencias.PublicacionExperiencia;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PublicacionExperienciaRepository extends JpaRepository<PublicacionExperiencia, Long> {
    boolean existsByReserva_IdAndEliminadaEnIsNull(Long reservaId);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"reserva.cliente", "reserva.salida.tour"})
    org.springframework.data.domain.Slice<PublicacionExperiencia> findByEliminadaEnIsNullOrderByCreadaEnDescIdDesc(
            org.springframework.data.domain.Pageable pagina);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"reserva.cliente", "reserva.salida.tour"})
    org.springframework.data.domain.Slice<PublicacionExperiencia>
        findByEliminadaEnIsNullAndOcultaFalseOrderByCreadaEnDescIdDesc(
            org.springframework.data.domain.Pageable pagina);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"reserva.cliente", "reserva.salida.tour"})
    java.util.Optional<PublicacionExperiencia> findByIdAndEliminadaEnIsNullAndOcultaFalse(Long id);

    @org.springframework.data.jpa.repository.Query("select p.reserva.id from PublicacionExperiencia p where p.id = :id")
    java.util.Optional<Long> buscarReservaId(@org.springframework.data.repository.query.Param("id") Long id);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select p from PublicacionExperiencia p where p.id = :id")
    java.util.Optional<PublicacionExperiencia> bloquearPorId(@org.springframework.data.repository.query.Param("id") Long id);
}
