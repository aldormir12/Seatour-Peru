package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.model.experiencias.*;
import com.seatour.seatour.repository.UsuarioRepository;
import com.seatour.seatour.repository.experiencias.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@Transactional(propagation = Propagation.MANDATORY)
public class AuditoriaModeracionExperienciaService {
    private final IncidenteExperienciaRepository incidentes;
    private final EventoModeracionExperienciaRepository eventos;
    private final UsuarioRepository usuarios;
    private final HuellaContenidoExperienciaService huellas;
    public AuditoriaModeracionExperienciaService(IncidenteExperienciaRepository incidentes,
            EventoModeracionExperienciaRepository eventos, UsuarioRepository usuarios, HuellaContenidoExperienciaService huellas) {
        this.incidentes = incidentes; this.eventos = eventos; this.usuarios = usuarios; this.huellas = huellas;
    }
    public void cambio(PublicacionExperiencia publicacion, ComentarioExperiencia comentario,
            boolean anterior, boolean nuevo, LoginRespuesta actor) {
        registrar(publicacion, comentario, anterior, nuevo, usuarios.getReferenceById(actor.id()),
                EventoModeracionExperiencia.Origen.ADMIN, null);
    }
    public void cambioIA(PublicacionExperiencia publicacion, ComentarioExperiencia comentario,
            boolean anterior, boolean nuevo, EvaluacionModeracionIA evaluacion) {
        registrar(publicacion, comentario, anterior, nuevo, null, EventoModeracionExperiencia.Origen.IA, evaluacion);
    }
    public void liberacionPreventiva(PublicacionExperiencia p, ComentarioExperiencia c, LoginRespuesta actor) {
        var incidente = (c == null ? incidentes.findByPublicacion_IdAndComentarioIsNull(p.getId())
                : incidentes.findByComentario_Id(c.getId())).orElse(null);
        boolean oculto = c == null ? p.isOculta() : c.isOculto();
        eventos.save(new EventoModeracionExperiencia(p, c, incidente, usuarios.getReferenceById(actor.id()),
                EventoModeracionExperiencia.Origen.ADMIN, EventoModeracionExperiencia.Accion.RESTAURADO,
                incidente == null ? null : incidente.getEstado(), "Liberación ADMIN de retención preventiva; no es una sanción.",
                c == null ? p.getDescripcion() : c.getTexto(), huellas.calcular(p, c),
                c == null ? p.getVersion() : c.getVersion(), oculto, oculto));
    }
    private void registrar(PublicacionExperiencia publicacion, ComentarioExperiencia comentario,
            boolean anterior, boolean nuevo, com.seatour.seatour.model.Usuario actor,
            EventoModeracionExperiencia.Origen origen, EvaluacionModeracionIA evaluacion) {
        if (anterior == nuevo) return;
        var incidente = (comentario == null ? incidentes.findByPublicacion_IdAndComentarioIsNull(publicacion.getId())
                : incidentes.findByComentario_Id(comentario.getId())).orElse(null);
        eventos.save(new EventoModeracionExperiencia(publicacion, comentario, incidente,
                actor, origen,
                nuevo ? EventoModeracionExperiencia.Accion.OCULTADO : EventoModeracionExperiencia.Accion.RESTAURADO,
                incidente == null ? null : incidente.getEstado(), null,
                comentario == null ? publicacion.getDescripcion() : comentario.getTexto(),
                huellas.calcular(publicacion, comentario), comentario == null ? publicacion.getVersion() : comentario.getVersion(),
                anterior, nuevo, evaluacion));
    }
}
