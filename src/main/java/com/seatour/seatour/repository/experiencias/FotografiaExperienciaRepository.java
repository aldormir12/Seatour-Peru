package com.seatour.seatour.repository.experiencias;

import com.seatour.seatour.model.experiencias.FotografiaExperiencia;
import org.springframework.data.jpa.repository.JpaRepository;

public interface FotografiaExperienciaRepository extends JpaRepository<FotografiaExperiencia, Long> {
    java.util.List<FotografiaExperiencia> findByPublicacion_IdOrderByPosicionAsc(Long publicacionId);
    java.util.List<FotografiaExperiencia> findByPublicacion_IdInOrderByPublicacion_IdAscPosicionAsc(
            java.util.Collection<Long> publicacionIds);
    java.util.Optional<FotografiaExperiencia> findByIdAndPublicacion_Id(Long id, Long publicacionId);
}
