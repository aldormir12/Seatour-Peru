package com.seatour.seatour.repository.experiencias;

import com.seatour.seatour.model.experiencias.MeGustaExperiencia;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MeGustaExperienciaRepository extends JpaRepository<MeGustaExperiencia, Long> {
    boolean existsByPublicacion_IdAndUsuario_Id(Long publicacionId, Long usuarioId);
    long countByPublicacion_Id(Long publicacionId);
    java.util.Optional<MeGustaExperiencia> findByPublicacion_IdAndUsuario_Id(Long publicacionId, Long usuarioId);

    @org.springframework.data.jpa.repository.Query("select m.publicacion.id as publicacionId, count(m) as cantidad "
            + "from MeGustaExperiencia m where m.publicacion.id in :ids group by m.publicacion.id")
    java.util.List<ConteoExperiencia> contarPorPublicaciones(@org.springframework.data.repository.query.Param("ids") java.util.Collection<Long> ids);
}
