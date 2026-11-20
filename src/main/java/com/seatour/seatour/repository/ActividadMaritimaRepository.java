package com.seatour.seatour.repository;

import com.seatour.seatour.model.ActividadMaritima;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ActividadMaritimaRepository extends JpaRepository<ActividadMaritima, String> {
    List<ActividadMaritima> findAllByOrderByNombreAscCodigoAsc();
}
