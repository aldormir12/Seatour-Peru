package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.dto.experiencias.MeGustaRespuesta;
import com.seatour.seatour.model.experiencias.MeGustaExperiencia;
import com.seatour.seatour.repository.UsuarioRepository;
import com.seatour.seatour.repository.experiencias.MeGustaExperienciaRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class MeGustaExperienciaService {
    private final MeGustaExperienciaRepository meGusta;
    private final UsuarioRepository usuarios;
    private final PropiedadPublicacionService publicaciones;
    private final AvisoExperienciaService avisos;
    public MeGustaExperienciaService(MeGustaExperienciaRepository meGusta, UsuarioRepository usuarios,
            PropiedadPublicacionService publicaciones, AvisoExperienciaService avisos) {
        this.meGusta = meGusta; this.usuarios = usuarios;
        this.publicaciones = publicaciones; this.avisos = avisos;
    }
    /** PUT y DELETE son idempotentes. Serializa también con ocultación y eliminación. */
    public MeGustaRespuesta cambiar(Long id, boolean dar, LoginRespuesta actor) {
        PropiedadPublicacionService.exigirAutenticado(actor);
        var publicacion = publicaciones.bloquear(id);
        PropiedadPublicacionService.exigirVisible(publicacion);
        var existente = meGusta.findByPublicacion_IdAndUsuario_Id(id, actor.id());
        if (dar && existente.isEmpty()) {
            meGusta.saveAndFlush(new MeGustaExperiencia(publicacion, usuarios.getReferenceById(actor.id())));
            avisos.meGusta(publicacion, actor);
        } else if (!dar && existente.isPresent()) {
            meGusta.delete(existente.get());
            meGusta.flush();
            avisos.retirarMeGusta(publicacion);
        }
        return new MeGustaRespuesta(id, dar, meGusta.countByPublicacion_Id(id));
    }
}
