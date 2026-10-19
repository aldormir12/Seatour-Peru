package com.seatour.seatour.repository.experiencias;

import com.seatour.seatour.model.experiencias.ComentarioExperiencia;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ComentarioExperienciaRepository extends JpaRepository<ComentarioExperiencia, Long> {
    @org.springframework.data.jpa.repository.Query("select count(c) > 0 from ComentarioExperiencia c left join c.principal principal "
            + "where c.autor.id = :autorId and c.autor.activo = true and c.eliminadaEn is null and c.oculto = false "
            + "and c.publicacion.eliminadaEn is null and c.publicacion.oculta = false "
            + "and (principal is null or (principal.eliminadaEn is null and principal.oculto = false))")
    boolean tieneAutorVisible(@org.springframework.data.repository.query.Param("autorId") Long autorId);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = "autor")
    org.springframework.data.domain.Page<ComentarioExperiencia> findByPublicacion_IdAndEliminadaEnIsNullAndOcultoFalseOrderByCreadaEnAscIdAsc(
            Long publicacionId, org.springframework.data.domain.Pageable pagina);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"autor", "principal"})
    @org.springframework.data.jpa.repository.Query("select c from ComentarioExperiencia c left join c.principal p where c.publicacion.id = :id "
            + "and c.eliminadaEn is null and c.oculto = false and "
            + "((:principalId is null and p is null) or (p.id = :principalId and p.eliminadaEn is null and p.oculto = false)) "
            + "order by c.creadaEn asc, c.id asc")
    org.springframework.data.domain.Page<ComentarioExperiencia> listarHilo(
            @org.springframework.data.repository.query.Param("id") Long id,
            @org.springframework.data.repository.query.Param("principalId") Long principalId,
            org.springframework.data.domain.Pageable pagina);

    @org.springframework.data.jpa.repository.Query("select c.principal.id as publicacionId, count(c) as cantidad "
            + "from ComentarioExperiencia c where c.principal.id in :ids and c.eliminadaEn is null and c.oculto = false group by c.principal.id")
    java.util.List<ConteoExperiencia> contarRespuestas(@org.springframework.data.repository.query.Param("ids") java.util.Collection<Long> ids);

    java.util.Optional<ComentarioExperiencia> findByIdAndPublicacion_Id(Long id, Long publicacionId);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = "autor")
    org.springframework.data.domain.Page<ComentarioExperiencia> findByPublicacion_IdAndEliminadaEnIsNullOrderByCreadaEnAscIdAsc(
            Long publicacionId, org.springframework.data.domain.Pageable pagina);

    @org.springframework.data.jpa.repository.Query("select c.publicacion.id as publicacionId, count(c) as cantidad "
            + "from ComentarioExperiencia c left join c.principal p where c.publicacion.id in :ids "
            + "and c.eliminadaEn is null and c.oculto = false and (p is null or (p.eliminadaEn is null and p.oculto = false)) group by c.publicacion.id")
    java.util.List<ConteoExperiencia> contarVisibles(@org.springframework.data.repository.query.Param("ids") java.util.Collection<Long> ids);

    @org.springframework.data.jpa.repository.Query("select c.autor.id as usuarioId, "
            + "c.autor.nombre as nombre, c.autor.apellido as apellido, max(c.creadaEn) as actividad "
            + "from ComentarioExperiencia c left join c.principal p where c.publicacion.id = :publicacionId "
            + "and c.autor.id <> :autorId and c.eliminadaEn is null and c.oculto = false and (p is null or (p.eliminadaEn is null and p.oculto = false)) "
            + "group by c.autor.id, c.autor.nombre, c.autor.apellido "
            + "order by max(c.creadaEn) desc, c.autor.id asc")
    java.util.List<ParticipanteAvisoExperiencia> participantesAviso(
            @org.springframework.data.repository.query.Param("publicacionId") Long publicacionId,
            @org.springframework.data.repository.query.Param("autorId") Long autorId);
}
