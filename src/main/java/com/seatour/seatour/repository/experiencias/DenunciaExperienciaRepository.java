package com.seatour.seatour.repository.experiencias;

import com.seatour.seatour.model.experiencias.DenunciaExperiencia;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.Collection;
import java.util.List;

public interface DenunciaExperienciaRepository extends JpaRepository<DenunciaExperiencia, Long> {
    interface ConteoIncidente {
        Long getIncidenteId();
        long getActuales();
        long getTotal();
    }
    @Query("select d.incidente.id as incidenteId, count(d) as total, "
            + "sum(case when d.ciclo = d.incidente.ciclo then 1 else 0 end) as actuales "
            + "from DenunciaExperiencia d where d.incidente.id in :ids group by d.incidente.id")
    List<ConteoIncidente> contarPorIncidentes(@Param("ids") Collection<Long> ids);
    boolean existsByIncidente_IdAndCicloAndDenunciante_Id(Long incidenteId, int ciclo, Long denuncianteId);
    long countByIncidente_Id(Long incidenteId);
    long countByIncidente_IdAndCiclo(Long incidenteId, int ciclo);
    @Query("select distinct d.denunciante.id from DenunciaExperiencia d "
            + "where d.incidente.id = :id and d.ciclo = :ciclo order by d.denunciante.id")
    List<Long> denunciantesDelCiclo(@Param("id") Long id, @Param("ciclo") int ciclo);
    Page<DenunciaExperiencia> findByIncidente_IdOrderByCreadaEnAscIdAsc(Long incidenteId, Pageable pagina);
}
