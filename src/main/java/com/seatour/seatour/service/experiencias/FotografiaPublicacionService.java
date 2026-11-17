package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.dto.experiencias.PublicacionRespuesta;
import com.seatour.seatour.model.experiencias.FotografiaExperiencia;
import com.seatour.seatour.repository.experiencias.*;
import com.seatour.seatour.service.experiencias.ia.ColaModeracionIA;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import java.util.List;

@Service
@Transactional
public class FotografiaPublicacionService {
    private final FotografiaExperienciaRepository fotos;
    private final PublicacionExperienciaRepository publicaciones;
    private final PropiedadPublicacionService propiedad;
    private final PublicacionRespuestaService respuestas;
    private final AlmacenFotografiaExperiencia almacen;
    private final ColaModeracionIA colaIA;
    private final EvaluacionModeracionIARepository evaluaciones;
    private final com.seatour.seatour.service.experiencias.ia.ConfiguracionModeracionIA configIA;
    public FotografiaPublicacionService(FotografiaExperienciaRepository fotos,
            PublicacionExperienciaRepository publicaciones, PropiedadPublicacionService propiedad,
            PublicacionRespuestaService respuestas, AlmacenFotografiaExperiencia almacen,
            ColaModeracionIA colaIA, com.seatour.seatour.service.experiencias.ia.ConfiguracionModeracionIA configIA,
            EvaluacionModeracionIARepository evaluaciones) {
        this.fotos = fotos; this.publicaciones = publicaciones; this.propiedad = propiedad;
        this.respuestas = respuestas; this.almacen = almacen;
        this.colaIA = colaIA;
        this.configIA = configIA;
        this.evaluaciones = evaluaciones;
    }
    public PublicacionRespuesta agregar(Long id, MultipartFile archivo, LoginRespuesta actor) {
        var publicacion = propiedad.bloquearPropia(id, actor);
        PropiedadPublicacionService.exigirActiva(publicacion);
        var actuales = fotos.findByPublicacion_IdOrderByPosicionAsc(id);
        if (actuales.size() >= 5)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "La publicación ya tiene cinco fotografías");
        int posicion = 1;
        var ocupadas = actuales.stream().map(FotografiaExperiencia::getPosicion).toList();
        while (ocupadas.contains(posicion)) posicion++;
        String nombre = almacen.guardar(archivo);
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCompletion(int estado) {
                if (estado == STATUS_ROLLED_BACK) almacen.eliminarSinFallar(nombre);
            }
        });
        fotos.saveAndFlush(new FotografiaExperiencia(publicacion, nombre, posicion));
        publicacion.registrarCambioFotografias();
        publicacion.reevaluarPreventivamente(configIA.isEvaluacionHabilitada());
        publicaciones.flush();
        colaIA.registrar(publicacion.getId(), null);
        return respuestas.convertir(List.of(publicacion)).getFirst();
    }
    public PublicacionRespuesta eliminar(Long id, Long fotoId, LoginRespuesta actor) {
        PropiedadPublicacionService.validarId(fotoId);
        var publicacion = propiedad.bloquearPropia(id, actor);
        PropiedadPublicacionService.exigirActiva(publicacion);
        var foto = fotos.findByIdAndPublicacion_Id(fotoId, id).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Fotografía no encontrada"));
        String nombre = foto.getArchivo();
        fotos.delete(foto);
        fotos.flush();
        publicacion.registrarCambioFotografias();
        publicacion.reevaluarPreventivamente(configIA.isEvaluacionHabilitada());
        publicaciones.flush();
        colaIA.registrar(publicacion.getId(), null);
        // La evaluación conserva archivoImagen incluso si se retira la foto de la publicación.
        // La evidencia histórica debe sobrevivir a esa retirada y a los despliegues.
        if (!evaluaciones.existsByArchivoImagen(nombre)) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { almacen.eliminarSinFallar(nombre); }
            });
        }
        return respuestas.convertir(List.of(publicacion)).getFirst();
    }
}
