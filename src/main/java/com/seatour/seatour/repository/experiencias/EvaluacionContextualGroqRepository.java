package com.seatour.seatour.repository.experiencias;

import com.seatour.seatour.model.experiencias.EvaluacionContextualGroq;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.time.Instant;
import java.util.*;

public interface EvaluacionContextualGroqRepository extends JpaRepository<EvaluacionContextualGroq, Long> {
    @Query("select c.estado, c.decisionContextual, count(c) from EvaluacionContextualGroq c group by c.estado, c.decisionContextual order by c.estado, c.decisionContextual")
    List<Object[]> resumirDecisionesAdmin();
    @Query("select c.categoria, count(c) from EvaluacionContextualGroq c where c.estado = :estado and c.categoria is not null group by c.categoria order by count(c) desc, c.categoria")
    List<Object[]> resumirCategoriasAdmin(@Param("estado") EvaluacionContextualGroq.Estado estado);
    @Query("select c from EvaluacionContextualGroq c join fetch c.evaluacion e "
            + "where e.id in :ids order by c.creadaEn desc, c.id desc")
    List<EvaluacionContextualGroq> consultarHistorialAdmin(@Param("ids") Collection<Long> ids);
    // Pausa de cuenta durable: no perder Retry-After al reiniciar ni adelantar otras tareas.
    @Query("select max(c.reintentarEn) from EvaluacionContextualGroq c "
            + "where c.ultimoError = 'LIMITE_PROVEEDOR' and c.reintentarEn > :ahora")
    Optional<Instant> pausaProveedor(@Param("ahora") Instant ahora);
    boolean existsByEvaluacion_IdAndModeloAndHuellaPolitica(Long evaluacion, String modelo, String huella);
    Optional<EvaluacionContextualGroq> findByEvaluacion_IdAndModeloAndHuellaPolitica(Long evaluacion, String modelo, String huella);
    @Query("select c.evaluacion.id from EvaluacionContextualGroq c where c.id = :id")
    Optional<Long> evaluacionId(@Param("id") Long id);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from EvaluacionContextualGroq c where c.id = :id")
    Optional<EvaluacionContextualGroq> bloquear(@Param("id") Long id);
    @Query("select c.id from EvaluacionContextualGroq c where "
            + "(c.estado = :pendiente "
            + "and (c.reintentarEn is null or c.reintentarEn <= :ahora)) or "
            + "(c.estado = :proceso "
            + "and c.venceEn <= :ahora) order by c.id")
    List<Long> pendientes(@Param("ahora") Instant ahora,
            @Param("pendiente") EvaluacionContextualGroq.Estado pendiente,
            @Param("proceso") EvaluacionContextualGroq.Estado proceso, Pageable pagina);
}
