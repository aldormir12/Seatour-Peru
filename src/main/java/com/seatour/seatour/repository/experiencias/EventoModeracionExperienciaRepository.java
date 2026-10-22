package com.seatour.seatour.repository.experiencias;

import com.seatour.seatour.model.experiencias.EventoModeracionExperiencia;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.domain.*;

public interface EventoModeracionExperienciaRepository extends JpaRepository<EventoModeracionExperiencia, Long> {
    Page<EventoModeracionExperiencia> findByPublicacion_IdAndComentarioIsNullOrderByCreadaEnAscIdAsc(Long publicacionId, Pageable pagina);
    Page<EventoModeracionExperiencia> findByComentario_IdOrderByCreadaEnAscIdAsc(Long comentarioId, Pageable pagina);
    boolean existsByPublicacion_IdAndComentarioIsNullAndOrigenAndHuellaContenido(
            Long publicacionId, EventoModeracionExperiencia.Origen origen, String huellaContenido);
    boolean existsByComentario_IdAndOrigenAndHuellaContenido(
            Long comentarioId, EventoModeracionExperiencia.Origen origen, String huellaContenido);
}
