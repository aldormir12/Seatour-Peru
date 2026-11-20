package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.experiencias.*;
import com.seatour.seatour.repository.experiencias.PublicacionExperienciaRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.util.List;

@Service
@Transactional(readOnly = true)
public class ConsultaPublicacionService {
    private final PublicacionExperienciaRepository publicaciones;
    private final PublicacionRespuestaService respuestas;
    public ConsultaPublicacionService(PublicacionExperienciaRepository publicaciones, PublicacionRespuestaService respuestas) {
        this.publicaciones = publicaciones; this.respuestas = respuestas;
    }
    public PublicacionesPagina feed(int pagina, int tamanio) {
        return feed(pagina, tamanio, false, null);
    }
    public PublicacionesPagina feed(int pagina, int tamanio, boolean soloMias,
            com.seatour.seatour.dto.LoginRespuesta actor) {
        if (pagina < 0 || tamanio < 1 || tamanio > 50)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La página debe ser no negativa y el tamaño debe estar entre 1 y 50");
        if (soloMias) {
            PropiedadPublicacionService.exigirAutenticado(actor);
            if (!"CLIENTE".equals(actor.rol()))
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Esta vista está disponible para clientes.");
        }
        var limite = PageRequest.of(pagina, tamanio);
        var resultado = soloMias
                ? publicaciones.findByReserva_Cliente_IdAndEliminadaEnIsNullAndOcultaFalseOrderByCreadaEnDescIdDesc(actor.id(), limite)
                : publicaciones.findByEliminadaEnIsNullAndOcultaFalseOrderByCreadaEnDescIdDesc(limite);
        return new PublicacionesPagina(respuestas.convertir(resultado.getContent()), pagina, tamanio, resultado.hasNext());
    }
    public List<TourMasCompartidoRespuesta> toursMasCompartidos() {
        return publicaciones.buscarToursMasCompartidos(PageRequest.of(0, 3));
    }
    public ActividadExperienciaRespuesta.Pagina miActividad(String filtro, boolean antiguas,
            int pagina, int tamanio, com.seatour.seatour.dto.LoginRespuesta actor) {
        PropiedadPublicacionService.exigirAutenticado(actor);
        if (!"CLIENTE".equals(actor.rol()))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Esta vista está disponible para clientes.");
        if (!java.util.Set.of("TODAS", "PUBLICACION", "LIKE_DADO", "COMENTARIO", "RECIBIDAS").contains(filtro)
                || pagina < 0 || tamanio < 1 || tamanio > 50 || (long) pagina * tamanio > Integer.MAX_VALUE)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Filtro o paginación no válidos");
        var resultado = publicaciones.consultarActividad(actor.id(), filtro, antiguas, PageRequest.of(pagina, tamanio));
        var elementos = resultado.getContent().stream().map(fila -> new ActividadExperienciaRespuesta(
                fila.getId(), fila.getTipo(), fila.getFecha(), fila.getPublicacionId(), fila.getExtracto())).toList();
        return new ActividadExperienciaRespuesta.Pagina(elementos, pagina, tamanio, resultado.hasNext());
    }
    public PublicacionRespuesta detalle(Long id) {
        PropiedadPublicacionService.validarId(id);
        var publicacion = publicaciones.findByIdAndEliminadaEnIsNullAndOcultaFalse(id)
                .orElseThrow(PropiedadPublicacionService::noEncontrada);
        return respuestas.convertir(List.of(publicacion)).getFirst();
    }
}
