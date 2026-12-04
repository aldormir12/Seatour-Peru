package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.experiencias.*;
import com.seatour.seatour.model.ZonaMaritima;
import com.seatour.seatour.model.experiencias.*;
import com.seatour.seatour.repository.experiencias.*;
import com.seatour.seatour.security.UsuarioPrincipal;
import org.springframework.security.core.context.SecurityContextHolder;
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
    private final com.seatour.seatour.repository.music.CancionRepository canciones;
    public PublicacionRespuestaService(FotografiaExperienciaRepository fotos,
            MeGustaExperienciaRepository meGusta, ComentarioExperienciaRepository comentarios,
            com.seatour.seatour.repository.music.CancionRepository canciones) {
        this.fotos = fotos; this.meGusta = meGusta; this.comentarios = comentarios;
        this.canciones = canciones;
    }
    public List<PublicacionRespuesta> convertir(List<PublicacionExperiencia> publicaciones) {
        if (publicaciones.isEmpty()) return List.of();
        var ids = publicaciones.stream().map(PublicacionExperiencia::getId).toList();
        var idsMusica = publicaciones.stream().map(PublicacionExperiencia::getCancionMusic).filter(Objects::nonNull)
                .map(com.seatour.seatour.model.music.Cancion::getId).collect(Collectors.toSet());
        var musica = idsMusica.isEmpty() ? Map.<Long, com.seatour.seatour.model.music.Cancion>of()
                : canciones.findAllById(idsMusica).stream().collect(Collectors.toMap(com.seatour.seatour.model.music.Cancion::getId, c -> c));
        var fotografias = fotos.findByPublicacion_IdInOrderByPublicacion_IdAscPosicionAsc(ids).stream()
                .collect(Collectors.groupingBy(f -> f.getPublicacion().getId()));
        var likes = conteos(meGusta.contarPorPublicaciones(ids));
        var autenticacion = SecurityContextHolder.getContext().getAuthentication();
        Set<Long> likesUsuario = autenticacion != null && autenticacion.isAuthenticated()
                && autenticacion.getPrincipal() instanceof UsuarioPrincipal usuario
                ? meGusta.buscarPublicacionesConMeGusta(ids, usuario.datos().id()) : Set.of();
        var respuestas = conteos(comentarios.contarVisibles(ids));
        return publicaciones.stream().map(p -> {
            var reserva = p.getReserva();
            var tour = reserva.getSalida().getTour();
            var cancion = p.getCancionMusic() == null ? null : musica.get(p.getCancionMusic().getId());
            var pista = cancion == null || !cancion.isActiva() ? null : new com.seatour.seatour.dto.music.MusicaPublicacionRespuesta(
                    cancion.getId(), cancion.getTitulo(), cancion.getArtista(), cancion.getDuracionMs(),
                    p.getInicioMusicaSegundo(), "/api/music/canciones/" + cancion.getId() + "/audio");
            return new PublicacionRespuesta(p.getId(), reserva.getCliente().getNombre(), tour.getId(),
                    tour.getNombre(), p.getDescripcion(), p.getCreadaEn(), p.getActualizadaEn(),
                    fotografias.getOrDefault(p.getId(), List.of()).stream().map(PublicacionRespuestaService::foto).toList(),
                    likes.getOrDefault(p.getId(), 0L), respuestas.getOrDefault(p.getId(), 0L), p.getVersion(),
                    reserva.getCliente().getId(), nombreZona(tour.getZonaMaritima()), likesUsuario.contains(p.getId()), p.getEstadoPublicacionIA(), pista);
        }).toList();
    }
    private static String nombreZona(ZonaMaritima zona) {
        if (zona == null) return null;
        return switch (zona) {
            case MANCORA -> "Máncora";
            case LOS_ORGANOS -> "Los Órganos";
            case EL_NURO -> "El Ñuro";
            case CABO_BLANCO -> "Cabo Blanco";
            case TALARA -> "Talara";
        };
    }
    public static FotografiaRespuesta foto(FotografiaExperiencia foto) {
        return new FotografiaRespuesta(foto.getId(), foto.getPosicion(),
                "/api/experiencias/" + foto.getPublicacion().getId() + "/fotos/" + foto.getId());
    }
    private Map<Long, Long> conteos(List<ConteoExperiencia> filas) {
        return filas.stream().collect(Collectors.toMap(ConteoExperiencia::getPublicacionId, ConteoExperiencia::getCantidad));
    }
}
