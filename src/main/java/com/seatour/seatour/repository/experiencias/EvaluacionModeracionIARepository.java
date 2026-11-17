package com.seatour.seatour.repository.experiencias;

import com.seatour.seatour.model.experiencias.EvaluacionModeracionIA;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.util.Optional;
import java.util.List;
import java.util.Collection;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

public interface EvaluacionModeracionIARepository extends JpaRepository<EvaluacionModeracionIA, Long> {
    boolean existsByArchivoImagen(String archivoImagen);
    Optional<EvaluacionModeracionIA> findFirstByPublicacion_IdAndFotografiaIdAndArchivoImagenAndTipoOrderByIdDesc(
            Long publicacionId, Long fotografiaId, String archivoImagen, EvaluacionModeracionIA.Tipo tipo);
    @Query("select e.estado, e.decision, count(e) from EvaluacionModeracionIA e group by e.estado, e.decision order by e.estado, e.decision")
    List<Object[]> resumirDecisionesAdmin();
    @Query("select key(c), count(e) from EvaluacionModeracionIA e join e.categorias c where c.marcada = true group by key(c) order by count(e) desc, key(c)")
    List<Object[]> resumirCategoriasAdmin();
    List<EvaluacionModeracionIA> findByPublicacion_IdAndComentarioIsNullAndVersionPublicacionOrderByIdDesc(Long id, long version);
    // Primero paginar IDs; nunca paginar un fetch join de la colección de categorías.
    @Query(value = "select e.id from EvaluacionModeracionIA e where e.publicacion.id = :id and e.comentario is null order by e.solicitadaEn desc, e.id desc",
            countQuery = "select count(e) from EvaluacionModeracionIA e where e.publicacion.id = :id and e.comentario is null")
    Page<Long> listarIdsPublicacion(@Param("id") Long id, Pageable pagina);
    @Query(value = "select e.id from EvaluacionModeracionIA e where e.publicacion.id = :id and e.comentario.id = :comentario order by e.solicitadaEn desc, e.id desc",
            countQuery = "select count(e) from EvaluacionModeracionIA e where e.publicacion.id = :id and e.comentario.id = :comentario")
    Page<Long> listarIdsComentario(@Param("id") Long id, @Param("comentario") Long comentario, Pageable pagina);
    @Query("select distinct e from EvaluacionModeracionIA e join fetch e.publicacion left join fetch e.comentario left join fetch e.categorias where e.id in :ids")
    List<EvaluacionModeracionIA> consultarConCategorias(@Param("ids") Collection<Long> ids);
    @Query("select e.publicacion.id from EvaluacionModeracionIA e where e.id = :id")
    Optional<Long> buscarPublicacionId(@Param("id") Long id);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select e from EvaluacionModeracionIA e where e.id = :id")
    Optional<EvaluacionModeracionIA> bloquear(@Param("id") Long id);
    @Query("select e from EvaluacionModeracionIA e where e.claveObjetivo = :clave and e.versionContenido = :version "
            + "and e.versionPublicacion = :versionP and e.huellaEntrada = :entrada and e.huellaContexto = :contexto "
            + "and e.modelo = :modelo and e.politica = :politica")
    Optional<EvaluacionModeracionIA> buscarDuplicada(@Param("clave") String clave, @Param("version") long version,
            @Param("versionP") long versionP, @Param("entrada") String entrada, @Param("contexto") String contexto,
            @Param("modelo") String modelo, @Param("politica") String politica);
}
