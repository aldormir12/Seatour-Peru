package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.experiencias.*;
import com.seatour.seatour.model.experiencias.*;
import com.seatour.seatour.repository.experiencias.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import java.util.*;
import java.util.stream.Collectors;

/** Montaje por lotes: no consulta contadores o fotografías por cada tarjeta. */
@Service
@Transactional(propagation = Propagation.MANDATORY, readOnly = true)
public class PublicacionRespuestaService {
    private final FotografiaExperienciaRepository fotos;
    private final MeGustaExperienciaRepository meGusta;
    private final ComentarioExperienciaRepository comentarios;
    public PublicacionRespuestaService(FotografiaExperienciaRepository fotos,
            MeGustaExperienciaRepository meGusta, ComentarioExperienciaRepository comentarios) {
        this.fotos = fotos; this.meGusta = meGusta; this.comentarios = comentarios;
    }
    public List<PublicacionRespuesta> convertir(List<PublicacionExperiencia> publicaciones) {
        if (publicaciones.isEmpty()) return List.of();
        var ids = publicaciones.stream().map(PublicacionExperiencia::getId).toList();
        var fotografias = fotos.findByPublicacion_IdInOrderByPublicacion_IdAscPosicionAsc(ids).stream()
                .collect(Collectors.groupingBy(f -> f.getPublicacion().getId()));
        var likes = conteos(meGusta.contarPorPublicaciones(ids));
        var respuestas = conteos(comentarios.contarVisibles(ids));
        return publicaciones.stream().map(p -> {
            var reserva = p.getReserva();
            var tour = reserva.getSalida().getTour();
            return new PublicacionRespuesta(p.getId(), reserva.getCliente().getNombre(), tour.getId(),
                    tour.getNombre(), p.getDescripcion(), p.getCreadaEn(), p.getActualizadaEn(),
                    fotografias.getOrDefault(p.getId(), List.of()).stream().map(PublicacionRespuestaService::foto).toList(),
                    likes.getOrDefault(p.getId(), 0L), respuestas.getOrDefault(p.getId(), 0L), p.getVersion(), reserva.getCliente().getId());
        }).toList();
    }
    public static FotografiaRespuesta foto(FotografiaExperiencia foto) {
        return new FotografiaRespuesta(foto.getId(), foto.getPosicion(),
                "/api/experiencias/" + foto.getPublicacion().getId() + "/fotos/" + foto.getId());
    }
    private Map<Long, Long> conteos(List<ConteoExperiencia> filas) {
        return filas.stream().collect(Collectors.toMap(ConteoExperiencia::getPublicacionId, ConteoExperiencia::getCantidad));
    }
}
