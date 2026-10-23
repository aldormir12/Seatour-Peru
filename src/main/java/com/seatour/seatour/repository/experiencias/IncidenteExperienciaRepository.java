package com.seatour.seatour.repository.experiencias;

import com.seatour.seatour.model.experiencias.IncidenteExperiencia;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import org.springframework.data.domain.*;
import java.util.Optional;
import java.util.List;
import org.springframework.data.jpa.domain.Specification;

public interface IncidenteExperienciaRepository extends JpaRepository<IncidenteExperiencia, Long>, JpaSpecificationExecutor<IncidenteExperiencia> {
    @Query("select i.resolucion, count(i) from IncidenteExperiencia i where i.estado = :estado and i.resolucion is not null group by i.resolucion order by i.resolucion")
    List<Object[]> resumirResolucionesAdmin(@Param("estado") IncidenteExperiencia.Estado estado);
    @Override
    @EntityGraph(attributePaths = {"publicacion.reserva.cliente", "comentario.autor", "comentario.principal.autor"})
    Page<IncidenteExperiencia> findAll(Specification<IncidenteExperiencia> filtro, Pageable pagina);
    @Override
    @EntityGraph(attributePaths = {"publicacion.reserva.cliente", "comentario.autor", "comentario.principal.autor"})
    Optional<IncidenteExperiencia> findById(Long id);
    interface Indicadores {
        long getAbiertos();
        long getEnRevision();
        long getCerrados();
        long getPendientesAtencion();
    }
    @Query(value = """
            SELECT count(*) FILTER (WHERE estado = 'ABIERTO') AS "abiertos",
                   count(*) FILTER (WHERE estado = 'EN_REVISION') AS "enRevision",
                   count(*) FILTER (WHERE estado = 'CERRADO') AS "cerrados",
                   count(*) FILTER (WHERE estado IN ('ABIERTO', 'EN_REVISION')) AS "pendientesAtencion"
            FROM experiencias_incidentes
            """, nativeQuery = true)
    Indicadores indicadoresGlobales();
    Optional<IncidenteExperiencia> findByPublicacion_IdAndComentarioIsNull(Long publicacionId);
    Optional<IncidenteExperiencia> findByComentario_Id(Long comentarioId);
    @Query("select i.publicacion.id from IncidenteExperiencia i where i.id = :id")
    Optional<Long> buscarPublicacionId(@Param("id") Long id);
    @Query("select i from IncidenteExperiencia i where (:estado is null or i.estado = :estado) order by i.actualizadaEn desc, i.id desc")
    Page<IncidenteExperiencia> listar(@Param("estado") IncidenteExperiencia.Estado estado, Pageable pagina);
}
