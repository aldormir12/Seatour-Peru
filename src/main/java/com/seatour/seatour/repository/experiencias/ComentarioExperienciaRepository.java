package com.seatour.seatour.repository.experiencias;

import com.seatour.seatour.model.experiencias.ComentarioExperiencia;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ComentarioExperienciaRepository extends JpaRepository<ComentarioExperiencia, Long> {
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = "autor")
    org.springframework.data.domain.Page<ComentarioExperiencia> findByPublicacion_IdAndEliminadaEnIsNullAndOcultoFalseOrderByCreadaEnAscIdAsc(
            Long publicacionId, org.springframework.data.domain.Pageable pagina);

    java.util.Optional<ComentarioExperiencia> findByIdAndPublicacion_Id(Long id, Long publicacionId);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = "autor")
    org.springframework.data.domain.Page<ComentarioExperiencia> findByPublicacion_IdAndEliminadaEnIsNullOrderByCreadaEnAscIdAsc(
            Long publicacionId, org.springframework.data.domain.Pageable pagina);

    @org.springframework.data.jpa.repository.Query("select c.publicacion.id as publicacionId, count(c) as cantidad "
            + "from ComentarioExperiencia c where c.publicacion.id in :ids "
            + "and c.eliminadaEn is null and c.oculto = false group by c.publicacion.id")
    java.util.List<ConteoExperiencia> contarVisibles(@org.springframework.data.repository.query.Param("ids") java.util.Collection<Long> ids);
}
