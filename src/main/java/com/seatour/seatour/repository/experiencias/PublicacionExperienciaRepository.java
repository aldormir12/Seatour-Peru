package com.seatour.seatour.repository.experiencias;

import com.seatour.seatour.model.experiencias.PublicacionExperiencia;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PublicacionExperienciaRepository extends JpaRepository<PublicacionExperiencia, Long> {
    @org.springframework.data.jpa.repository.Query("select count(p) > 0 from PublicacionExperiencia p where p.reserva.cliente.id = :autorId "
            + "and p.reserva.cliente.activo = true and p.eliminadaEn is null and p.oculta = false and p.estadoPublicacionIA = 'PUBLICADO'")
    boolean tieneAutorVisible(@org.springframework.data.repository.query.Param("autorId") Long autorId);

    boolean existsByReserva_IdAndEliminadaEnIsNull(Long reservaId);

    @org.springframework.data.jpa.repository.Query(
            "select new com.seatour.seatour.dto.experiencias.TourMasCompartidoRespuesta("
            + "t.id, t.nombre, t.imagenUrl, count(p.id)) "
            + "from PublicacionExperiencia p join p.reserva r join r.salida s join s.tour t "
            + "where p.eliminadaEn is null and p.oculta = false and p.estadoPublicacionIA = 'PUBLICADO' "
            + "group by t.id, t.nombre, t.imagenUrl "
            + "order by count(p.id) desc, t.id asc")
    java.util.List<com.seatour.seatour.dto.experiencias.TourMasCompartidoRespuesta> buscarToursMasCompartidos(
            org.springframework.data.domain.Pageable limite);


    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"reserva.cliente", "reserva.salida.tour"})
    org.springframework.data.domain.Slice<PublicacionExperiencia> findByEliminadaEnIsNullOrderByCreadaEnDescIdDesc(
            org.springframework.data.domain.Pageable pagina);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"reserva.cliente", "reserva.salida.tour"})
    @org.springframework.data.jpa.repository.Query("select p from PublicacionExperiencia p where p.eliminadaEn is null "
            + "and p.oculta = false and p.estadoPublicacionIA = 'PUBLICADO' order by p.creadaEn desc, p.id desc")
    org.springframework.data.domain.Slice<PublicacionExperiencia>
        findByEliminadaEnIsNullAndOcultaFalseOrderByCreadaEnDescIdDesc(
            org.springframework.data.domain.Pageable pagina);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"reserva.cliente", "reserva.salida.tour"})
    org.springframework.data.domain.Slice<PublicacionExperiencia>
        findByReserva_Cliente_IdAndEliminadaEnIsNullAndOcultaFalseOrderByCreadaEnDescIdDesc(
            Long clienteId, org.springframework.data.domain.Pageable pagina);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"reserva.cliente", "reserva.salida.tour"})
    @org.springframework.data.jpa.repository.Query("select p from PublicacionExperiencia p where p.id = :id "
            + "and p.eliminadaEn is null and p.oculta = false and p.estadoPublicacionIA = 'PUBLICADO'")
    java.util.Optional<PublicacionExperiencia> findByIdAndEliminadaEnIsNullAndOcultaFalse(
            @org.springframework.data.repository.query.Param("id") Long id);

    @org.springframework.data.jpa.repository.Query("select p.reserva.id from PublicacionExperiencia p where p.id = :id")
    java.util.Optional<Long> buscarReservaId(@org.springframework.data.repository.query.Param("id") Long id);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select p from PublicacionExperiencia p where p.id = :id")
    java.util.Optional<PublicacionExperiencia> bloquearPorId(@org.springframework.data.repository.query.Param("id") Long id);
}
