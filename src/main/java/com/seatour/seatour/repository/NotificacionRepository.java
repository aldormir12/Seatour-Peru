package com.seatour.seatour.repository;

import com.seatour.seatour.model.Notificacion;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.time.Instant;
import java.util.Optional;

public interface NotificacionRepository extends JpaRepository<Notificacion, Long> {
    Page<Notificacion> findByUsuario_IdOrderByCreadaEnDescIdDesc(Long usuarioId, Pageable pagina);
    long countByUsuario_IdAndLeidaEnIsNull(Long usuarioId);
    Page<Notificacion> findByUsuario_IdAndTipoNotInOrderByCreadaEnDescIdDesc(Long usuarioId,
            java.util.Collection<String> tipos, Pageable pagina);
    long countByUsuario_IdAndTipoNotInAndLeidaEnIsNull(Long usuarioId, java.util.Collection<String> tipos);
    Optional<Notificacion> findByIdAndUsuario_Id(Long id, Long usuarioId);
    Optional<Notificacion> findByUsuario_IdAndClaveDeduplicacion(Long usuarioId, String claveDeduplicacion);

    @Query("select n from Notificacion n where n.tipo = 'METEOROLOGIA_ADVERSA' "
            + "and n.claveDeduplicacion like :prefijo and length(n.claveDeduplicacion) = :longitud")
    java.util.List<Notificacion> buscarMeteorologicasActivas(@Param("prefijo") String prefijo,
            @Param("longitud") int longitud);

    // Solo cierra la clave del episodio; preserva mensaje, fecha y lectura incluso con lecturas concurrentes.
    @Modifying
    @Query("update Notificacion n set n.claveDeduplicacion = :historica "
            + "where n.id = :id and n.tipo = 'METEOROLOGIA_ADVERSA' and n.claveDeduplicacion = :anterior")
    int cerrarEpisodioMeteorologico(@Param("id") Long id, @Param("anterior") String anterior,
            @Param("historica") String historica);

    @Query("select n from Notificacion n where n.usuario.id = :usuarioId "
            + "and n.tipo in ('EXPERIENCIA_ME_GUSTA', 'EXPERIENCIA_COMENTARIO') order by n.id")
    java.util.List<Notificacion> buscarSociales(@Param("usuarioId") Long usuarioId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update Notificacion n set n.leidaEn = :ahora "
            + "where n.id = :id and n.usuario.id = :usuarioId and n.leidaEn is null")
    int marcarLeida(@Param("id") Long id, @Param("usuarioId") Long usuarioId, @Param("ahora") Instant ahora);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update Notificacion n set n.leidaEn = :ahora "
            + "where n.usuario.id = :usuarioId and n.leidaEn is null")
    int marcarTodasLeidas(@Param("usuarioId") Long usuarioId, @Param("ahora") Instant ahora);
}
