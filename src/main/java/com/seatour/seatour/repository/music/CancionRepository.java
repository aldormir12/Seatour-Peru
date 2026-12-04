package com.seatour.seatour.repository.music;

import com.seatour.seatour.model.music.Cancion;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.util.*;

public interface CancionRepository extends JpaRepository<Cancion, Long> {
    Optional<Cancion> findByIdAndActivaTrue(Long id);

    @Query("""
        select c from Cancion c where c.activa = true
        and (lower(c.titulo) like :busqueda escape '!' or lower(c.artista) like :busqueda escape '!')
        and (:clasificacion is null or lower(c.clasificacion) = :clasificacion)
        """)
    Slice<Cancion> buscar(@Param("busqueda") String busqueda,
            @Param("clasificacion") String clasificacion, Pageable pagina);

    @Query("select distinct c.clasificacion from Cancion c where c.activa = true and c.clasificacion is not null order by c.clasificacion")
    List<String> clasificaciones();
}
