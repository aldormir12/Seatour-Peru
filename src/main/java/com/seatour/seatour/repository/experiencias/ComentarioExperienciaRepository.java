package com.seatour.seatour.repository.experiencias;

import com.seatour.seatour.model.experiencias.ComentarioExperiencia;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import org.springframework.data.domain.*;
import java.util.*;

public interface ComentarioExperienciaRepository extends JpaRepository<ComentarioExperiencia, Long> {
    @EntityGraph(attributePaths = {"autor", "principal", "principal.autor"})
    List<ComentarioExperiencia> findByPublicacion_IdAndAvisoPendienteTrueAndEliminadaEnIsNull(Long id);
    String VISIBLE = "c.eliminadaEn is null and c.oculto = false and c.estadoPublicacionIA = 'PUBLICADO' "
            + "and c.publicacion.eliminadaEn is null and c.publicacion.oculta = false "
            + "and c.publicacion.estadoPublicacionIA = 'PUBLICADO' "
            + "and (p is null or (p.eliminadaEn is null and p.oculto = false and p.estadoPublicacionIA = 'PUBLICADO')) ";

    @Query("select count(c) > 0 from ComentarioExperiencia c left join c.principal p where " + VISIBLE
            + "and c.autor.id = :autorId and c.autor.activo = true")
    boolean tieneAutorVisible(@Param("autorId") Long autorId);

    @EntityGraph(attributePaths = "autor")
    @Query("select c from ComentarioExperiencia c left join c.principal p where c.publicacion.id = :publicacionId and "
            + VISIBLE + "order by c.creadaEn asc, c.id asc")
    Page<ComentarioExperiencia> findByPublicacion_IdAndEliminadaEnIsNullAndOcultoFalseOrderByCreadaEnAscIdAsc(
            @Param("publicacionId") Long publicacionId, Pageable pagina);

    @EntityGraph(attributePaths = {"autor", "principal", "enRespuestaA", "enRespuestaA.autor"})
    @Query("select c from ComentarioExperiencia c left join c.principal p where c.publicacion.id = :id and "
            + VISIBLE + "and ((:principalId is null and p is null) or p.id = :principalId) order by c.creadaEn asc, c.id asc")
    Page<ComentarioExperiencia> listarHilo(@Param("id") Long id, @Param("principalId") Long principalId, Pageable pagina);

    @Query("select p.id as publicacionId, count(c) as cantidad from ComentarioExperiencia c left join c.principal p "
            + "where p.id in :ids and " + VISIBLE + "group by p.id")
    List<ConteoExperiencia> contarRespuestas(@Param("ids") Collection<Long> ids);

    Optional<ComentarioExperiencia> findByIdAndPublicacion_Id(Long id, Long publicacionId);

    @EntityGraph(attributePaths = "autor")
    Page<ComentarioExperiencia> findByPublicacion_IdAndEliminadaEnIsNullOrderByCreadaEnAscIdAsc(Long publicacionId, Pageable pagina);

    @Query("select c.publicacion.id as publicacionId, count(c) as cantidad from ComentarioExperiencia c left join c.principal p "
            + "where c.publicacion.id in :ids and " + VISIBLE + "group by c.publicacion.id")
    List<ConteoExperiencia> contarVisibles(@Param("ids") Collection<Long> ids);

    @Query("select c.autor.id as usuarioId, c.autor.nombre as nombre, c.autor.apellido as apellido, max(c.creadaEn) as actividad "
            + "from ComentarioExperiencia c left join c.principal p where c.publicacion.id = :publicacionId "
            + "and c.autor.id <> :autorId and " + VISIBLE
            + "group by c.autor.id, c.autor.nombre, c.autor.apellido order by max(c.creadaEn) desc, c.autor.id asc")
    List<ParticipanteAvisoExperiencia> participantesAviso(@Param("publicacionId") Long publicacionId, @Param("autorId") Long autorId);
}
