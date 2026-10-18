package com.seatour.seatour.repository.experiencias;

import com.seatour.seatour.model.experiencias.MeGustaExperiencia;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MeGustaExperienciaRepository extends JpaRepository<MeGustaExperiencia, Long> {
    boolean existsByPublicacion_IdAndUsuario_Id(Long publicacionId, Long usuarioId);
    long countByPublicacion_Id(Long publicacionId);
    java.util.Optional<MeGustaExperiencia> findByPublicacion_IdAndUsuario_Id(Long publicacionId, Long usuarioId);

    @org.springframework.data.jpa.repository.Query("select m.publicacion.id from MeGustaExperiencia m "
            + "where m.publicacion.id in :ids and m.usuario.id = :usuarioId")
    java.util.Set<Long> buscarPublicacionesConMeGusta(
            @org.springframework.data.repository.query.Param("ids") java.util.Collection<Long> ids,
            @org.springframework.data.repository.query.Param("usuarioId") Long usuarioId);

    @org.springframework.data.jpa.repository.Query("select m.publicacion.id as publicacionId, count(m) as cantidad "
            + "from MeGustaExperiencia m where m.publicacion.id in :ids group by m.publicacion.id")
    java.util.List<ConteoExperiencia> contarPorPublicaciones(@org.springframework.data.repository.query.Param("ids") java.util.Collection<Long> ids);

    @org.springframework.data.jpa.repository.Query("select m.usuario.id as usuarioId, "
            + "m.usuario.nombre as nombre, m.usuario.apellido as apellido, max(m.creadaEn) as actividad "
            + "from MeGustaExperiencia m where m.publicacion.id = :publicacionId "
            + "and m.usuario.id <> :autorId "
            + "group by m.usuario.id, m.usuario.nombre, m.usuario.apellido "
            + "order by max(m.creadaEn) desc, m.usuario.id asc")
    java.util.List<ParticipanteAvisoExperiencia> participantesAviso(
            @org.springframework.data.repository.query.Param("publicacionId") Long publicacionId,
            @org.springframework.data.repository.query.Param("autorId") Long autorId);
}
