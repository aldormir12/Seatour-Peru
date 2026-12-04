package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.dto.experiencias.*;
import com.seatour.seatour.model.experiencias.PublicacionExperiencia;
import com.seatour.seatour.repository.experiencias.PublicacionExperienciaRepository;
import com.seatour.seatour.service.experiencias.ia.ColaModeracionIA;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.server.ResponseStatusException;
import java.util.List;

@Service
@Validated
@Transactional
public class EscrituraPublicacionService {
    private final PublicacionExperienciaRepository publicaciones;
    private final ElegibilidadExperienciaService elegibilidad;
    private final PropiedadPublicacionService propiedad;
    private final PublicacionRespuestaService respuestas;
    private final LenguajeExperienciaValidator lenguaje;
    private final com.seatour.seatour.service.music.MusicaPublicacionService musica;
    private final ColaModeracionIA colaIA;
    private final com.seatour.seatour.service.experiencias.ia.ConfiguracionModeracionIA configIA;
    public EscrituraPublicacionService(PublicacionExperienciaRepository publicaciones,
            ElegibilidadExperienciaService elegibilidad, PropiedadPublicacionService propiedad,
            PublicacionRespuestaService respuestas, LenguajeExperienciaValidator lenguaje,
            ColaModeracionIA colaIA, com.seatour.seatour.service.experiencias.ia.ConfiguracionModeracionIA configIA,
            com.seatour.seatour.service.music.MusicaPublicacionService musica) {
        this.publicaciones = publicaciones; this.elegibilidad = elegibilidad;
        this.propiedad = propiedad; this.respuestas = respuestas;
        this.lenguaje = lenguaje;
        this.colaIA = colaIA;
        this.configIA = configIA;
        this.musica = musica;
    }
    public PublicacionRespuesta crear(@Valid PublicacionCreacion datos, LoginRespuesta actor) {
        var reserva = elegibilidad.exigirParaPublicar(datos.reservaId(), actor);
        lenguaje.validar(datos.descripcion());
        var publicacion = new PublicacionExperiencia(reserva, datos.descripcion());
        musica.aplicar(publicacion, datos.musica());
        publicacion.iniciarModeracionPreventiva(configIA.isEvaluacionHabilitada());
        publicaciones.saveAndFlush(publicacion);
        colaIA.registrar(publicacion.getId(), null);
        return respuestas.convertir(List.of(publicacion)).getFirst();
    }
    public PublicacionRespuesta editar(Long id, @Valid PublicacionEdicion datos, LoginRespuesta actor) {
        var publicacion = propiedad.bloquearPropia(id, actor);
        PropiedadPublicacionService.exigirActiva(publicacion);
        if (publicacion.getVersion() != datos.version())
            throw new ResponseStatusException(HttpStatus.CONFLICT, "La publicación cambió. Vuelve a consultarla antes de editar");
        lenguaje.validar(datos.descripcion());
        boolean cambiaTexto = !publicacion.getDescripcion().equals(datos.descripcion().strip());
        publicacion.editar(datos.descripcion());
        musica.aplicar(publicacion, datos.musica());
        if (cambiaTexto || publicacion.isRetenidaIA()) publicacion.reevaluarPreventivamente(configIA.isEvaluacionHabilitada());
        publicaciones.flush();
        colaIA.registrar(publicacion.getId(), null);
        return respuestas.convertir(List.of(publicacion)).getFirst();
    }
    public void eliminar(Long id, LoginRespuesta actor) {
        var publicacion = propiedad.bloquearPropia(id, actor);
        // Idempotente: repetir la eliminación propia no modifica el histórico.
        publicacion.eliminar();
        publicaciones.flush();
    }
}
