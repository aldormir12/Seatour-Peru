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
    public PublicacionRespuesta detalle(Long id) {
        PropiedadPublicacionService.validarId(id);
        var publicacion = publicaciones.findByIdAndEliminadaEnIsNullAndOcultaFalse(id)
                .orElseThrow(PropiedadPublicacionService::noEncontrada);
        return respuestas.convertir(List.of(publicacion)).getFirst();
    }
}
