package com.seatour.seatour.repository.experiencias;

import com.seatour.seatour.model.experiencias.PublicacionExperiencia;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PublicacionExperienciaRepository extends JpaRepository<PublicacionExperiencia, Long> {
    /** Una sola cronología paginada; no combinar páginas independientes en memoria. */
    @org.springframework.data.jpa.repository.Query(value = """
            WITH base AS (
                SELECT p.id, p.descripcion, p.creada_en, r.cliente_id,
                       (p.oculta = false AND p.estado_publicacion_ia = 'PUBLICADO') AS visible
                FROM experiencias_publicaciones p JOIN reservas r ON r.id = p.reserva_id
                WHERE p.eliminada_en IS NULL
            ), comentarios AS (
                SELECT c.id, c.autor_id, c.publicacion_id, c.texto, c.creada_en,
                       b.cliente_id, b.descripcion,
                       h.autor_id AS autor_hilo, d.autor_id AS autor_destino,
                       (b.visible AND c.oculto = false AND c.estado_publicacion_ia = 'PUBLICADO'
                         AND (h.id IS NULL OR (h.eliminada_en IS NULL AND h.oculto = false
                                              AND h.estado_publicacion_ia = 'PUBLICADO'))
                         AND (d.id IS NULL OR (d.eliminada_en IS NULL AND d.oculto = false
                                              AND d.estado_publicacion_ia = 'PUBLICADO'))) AS visible
                FROM experiencias_comentarios c JOIN base b ON b.id = c.publicacion_id
                LEFT JOIN experiencias_comentarios h ON h.id = c.principal_id
                LEFT JOIN experiencias_comentarios d ON d.id = c.en_respuesta_a_id
                WHERE c.eliminada_en IS NULL
            ), actividad AS (
                SELECT b.id, 'PUBLICACION' AS tipo, b.creada_en AS fecha,
                       CASE WHEN b.visible THEN b.id END AS publicacion_id,
                       CASE WHEN b.visible THEN left(b.descripcion, 200) END AS extracto
                FROM base b WHERE b.cliente_id = :usuario
                UNION ALL
                SELECT m.id, 'LIKE_DADO', m.creada_en, b.id, left(b.descripcion, 200)
                FROM experiencias_me_gusta m JOIN base b ON b.id = m.publicacion_id
                WHERE m.usuario_id = :usuario AND b.visible
                UNION ALL
                SELECT c.id, 'COMENTARIO', c.creada_en,
                       CASE WHEN c.visible THEN c.publicacion_id END,
                       CASE WHEN c.visible THEN left(c.texto, 200) END
                FROM comentarios c WHERE c.autor_id = :usuario
                UNION ALL
                SELECT m.id, 'LIKE_RECIBIDO', m.creada_en, b.id, left(b.descripcion, 200)
                FROM experiencias_me_gusta m JOIN base b ON b.id = m.publicacion_id
                WHERE b.cliente_id = :usuario AND m.usuario_id <> :usuario AND b.visible
                UNION ALL
                SELECT c.id, 'COMENTARIO_RECIBIDO', c.creada_en, c.publicacion_id, left(c.texto, 200)
                FROM comentarios c WHERE c.autor_id <> :usuario AND c.visible
                    AND (c.cliente_id = :usuario OR c.autor_hilo = :usuario OR c.autor_destino = :usuario)
            )
            SELECT id, tipo, fecha, publicacion_id AS "publicacionId", extracto FROM actividad
            WHERE (:filtro = 'TODAS' OR tipo = :filtro
                   OR (:filtro = 'RECIBIDAS' AND tipo IN ('LIKE_RECIBIDO', 'COMENTARIO_RECIBIDO')))
            ORDER BY CASE WHEN :antiguas THEN fecha END ASC,
                     CASE WHEN NOT :antiguas THEN fecha END DESC, tipo ASC, id ASC
            """, nativeQuery = true)
    org.springframework.data.domain.Slice<ActividadExperienciaFila> consultarActividad(
            @org.springframework.data.repository.query.Param("usuario") Long usuario,
            @org.springframework.data.repository.query.Param("filtro") String filtro,
            @org.springframework.data.repository.query.Param("antiguas") boolean antiguas,
            org.springframework.data.domain.Pageable pagina);

    @org.springframework.data.jpa.repository.Query("select count(p) > 0 from PublicacionExperiencia p where p.reserva.cliente.id = :autorId "
            + "and p.reserva.cliente.activo = true and p.eliminadaEn is null and p.oculta = false and p.estadoPublicacionIA = 'PUBLICADO'")
    boolean tieneAutorVisible(@org.springframework.data.repository.query.Param("autorId") Long autorId);

    boolean existsByReserva_IdAndEliminadaEnIsNull(Long reservaId);

    @org.springframework.data.jpa.repository.Query(
            "select new com.seatour.seatour.dto.experiencias.TourMasCompartidoRespuesta("
            + "t.id, t.nombre, t.imagenUrl, count(p.id)) "
            + "from PublicacionExperiencia p join p.reserva r join r.salida s join s.tour t "
            + "where p.eliminadaEn is null and p.oculta = false and p.estadoPublicacionIA = 'PUBLICADO' "
            + "group by t.id, t.nombre, t.imagenUrl "
            + "order by count(p.id) desc, t.id asc")
    java.util.List<com.seatour.seatour.dto.experiencias.TourMasCompartidoRespuesta> buscarToursMasCompartidos(
            org.springframework.data.domain.Pageable limite);


    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"reserva.cliente", "reserva.salida.tour"})
    org.springframework.data.domain.Slice<PublicacionExperiencia> findByEliminadaEnIsNullOrderByCreadaEnDescIdDesc(
            org.springframework.data.domain.Pageable pagina);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"reserva.cliente", "reserva.salida.tour"})
    @org.springframework.data.jpa.repository.Query("select p from PublicacionExperiencia p where p.eliminadaEn is null "
            + "and p.oculta = false and p.estadoPublicacionIA = 'PUBLICADO' order by p.creadaEn desc, p.id desc")
    org.springframework.data.domain.Slice<PublicacionExperiencia>
        findByEliminadaEnIsNullAndOcultaFalseOrderByCreadaEnDescIdDesc(
            org.springframework.data.domain.Pageable pagina);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"reserva.cliente", "reserva.salida.tour"})
    org.springframework.data.domain.Slice<PublicacionExperiencia>
        findByReserva_Cliente_IdAndEliminadaEnIsNullAndOcultaFalseOrderByCreadaEnDescIdDesc(
            Long clienteId, org.springframework.data.domain.Pageable pagina);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"reserva.cliente", "reserva.salida.tour"})
    @org.springframework.data.jpa.repository.Query("select p from PublicacionExperiencia p where p.id = :id "
            + "and p.eliminadaEn is null and p.oculta = false and p.estadoPublicacionIA = 'PUBLICADO'")
    java.util.Optional<PublicacionExperiencia> findByIdAndEliminadaEnIsNullAndOcultaFalse(
            @org.springframework.data.repository.query.Param("id") Long id);

    @org.springframework.data.jpa.repository.Query("select p.reserva.id from PublicacionExperiencia p where p.id = :id")
    java.util.Optional<Long> buscarReservaId(@org.springframework.data.repository.query.Param("id") Long id);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select p from PublicacionExperiencia p where p.id = :id")
    java.util.Optional<PublicacionExperiencia> bloquearPorId(@org.springframework.data.repository.query.Param("id") Long id);
}
