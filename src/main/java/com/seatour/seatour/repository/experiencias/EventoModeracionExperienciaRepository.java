package com.seatour.seatour.repository.experiencias;

import com.seatour.seatour.model.experiencias.EventoModeracionExperiencia;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.repository.Query;
import java.util.List;
import java.util.Optional;
import java.util.Collection;

public interface EventoModeracionExperienciaRepository extends JpaRepository<EventoModeracionExperiencia, Long> {
    interface ResumenPorAdministrador {
        Long getActorId();
        Long getEventos();
        java.time.Instant getUltimaActividad();
    }

    @Query("""
            select e.actor.id as actorId, count(e) as eventos, max(e.creadaEn) as ultimaActividad
            from EventoModeracionExperiencia e
            where e.origen = :origen
              and e.actor.id in :administradores
            group by e.actor.id
            """)
    List<ResumenPorAdministrador> resumirPorAdministradores(
            @org.springframework.data.repository.query.Param("administradores") Collection<Long> administradores,
            @org.springframework.data.repository.query.Param("origen") EventoModeracionExperiencia.Origen origen);

    Optional<EventoModeracionExperiencia> findFirstByIncidente_IdAndCicloAndAccionOrderByCreadaEnDescIdDesc(
            Long incidenteId, int ciclo, EventoModeracionExperiencia.Accion accion);
    boolean existsByIncidente_IdAndCicloAndAccionAndOrigen(Long incidenteId, int ciclo,
            EventoModeracionExperiencia.Accion accion, EventoModeracionExperiencia.Origen origen);
    Optional<EventoModeracionExperiencia> findFirstByComentario_IdAndAccionInOrderByCreadaEnDescIdDesc(
            Long comentarioId, Collection<EventoModeracionExperiencia.Accion> acciones);
    Optional<EventoModeracionExperiencia> findFirstByPublicacion_IdAndComentarioIsNullAndAccionInOrderByCreadaEnDescIdDesc(
            Long publicacionId, Collection<EventoModeracionExperiencia.Accion> acciones);
    @Query("select e.origen, e.accion, count(e) from EventoModeracionExperiencia e group by e.origen, e.accion order by e.origen, e.accion")
    List<Object[]> resumirAccionesAdmin();
    boolean existsByEvaluacionIa_IdAndAccion(Long evaluacionId, EventoModeracionExperiencia.Accion accion);
    Page<EventoModeracionExperiencia> findByPublicacion_IdAndComentarioIsNullOrderByCreadaEnAscIdAsc(Long publicacionId, Pageable pagina);
    Page<EventoModeracionExperiencia> findByComentario_IdOrderByCreadaEnAscIdAsc(Long comentarioId, Pageable pagina);
    @Query("select count(e) > 0 from EventoModeracionExperiencia e where e.publicacion.id = :publicacionId "
            + "and e.comentario is null and e.origen = :origen and e.huellaContenido = :huellaContenido "
            + "and e.accion <> 'EVIDENCIA_REVELADA'")
    boolean existsByPublicacion_IdAndComentarioIsNullAndOrigenAndHuellaContenido(
            @org.springframework.data.repository.query.Param("publicacionId") Long publicacionId,
            @org.springframework.data.repository.query.Param("origen") EventoModeracionExperiencia.Origen origen,
            @org.springframework.data.repository.query.Param("huellaContenido") String huellaContenido);
    @Query("select count(e) > 0 from EventoModeracionExperiencia e where e.comentario.id = :comentarioId "
            + "and e.origen = :origen and e.huellaContenido = :huellaContenido and e.accion <> 'EVIDENCIA_REVELADA'")
    boolean existsByComentario_IdAndOrigenAndHuellaContenido(
            @org.springframework.data.repository.query.Param("comentarioId") Long comentarioId,
            @org.springframework.data.repository.query.Param("origen") EventoModeracionExperiencia.Origen origen,
            @org.springframework.data.repository.query.Param("huellaContenido") String huellaContenido);
}
