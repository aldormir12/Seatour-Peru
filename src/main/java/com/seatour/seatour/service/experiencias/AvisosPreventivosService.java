package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.model.experiencias.PublicacionExperiencia;
import com.seatour.seatour.repository.UsuarioRepository;
import com.seatour.seatour.repository.experiencias.ComentarioExperienciaRepository;
import com.seatour.seatour.service.NotificacionService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import java.util.TreeSet;

/** Entrega transaccional diferida: no anunciar intervenciones privadas ni duplicar avisos. */
@Service
@Transactional(propagation = Propagation.MANDATORY)
public class AvisosPreventivosService {
    private final ComentarioExperienciaRepository comentarios;
    private final UsuarioRepository usuarios;
    private final AvisoExperienciaService avisos;
    private final NotificacionService notificaciones;
    public AvisosPreventivosService(ComentarioExperienciaRepository comentarios, UsuarioRepository usuarios,
            AvisoExperienciaService avisos, NotificacionService notificaciones) {
        this.comentarios = comentarios; this.usuarios = usuarios; this.avisos = avisos; this.notificaciones = notificaciones;
    }
    public void publicarAvisos(PublicacionExperiencia p) {
        if (p.isRetenidaIA() || p.isOculta() || p.getEliminadaEn() != null) return;
        var candidatos = comentarios.findByPublicacion_IdAndAvisoPendienteTrueAndEliminadaEnIsNull(p.getId()).stream()
                .filter(c -> !c.isOculto() && !c.isRetenidaIA())
                .filter(c -> c.getPrincipal() == null || (!c.getPrincipal().isRetenidaIA()
                        && !c.getPrincipal().isOculto() && c.getPrincipal().getEliminadaEn() == null)).toList();
        var destinos = new TreeSet<Long>();
        for (var c : candidatos) {
            if (!p.getReserva().getCliente().getId().equals(c.getAutor().getId())) destinos.add(p.getReserva().getCliente().getId());
            if (c.getPrincipal() != null && !c.getPrincipal().getAutor().getId().equals(c.getAutor().getId()))
                destinos.add(c.getPrincipal().getAutor().getId());
        }
        destinos.forEach(id -> usuarios.bloquearPorId(id).orElseThrow());
        for (var c : candidatos) {
            avisos.comentario(p, new LoginRespuesta(c.getAutor().getId(), c.getAutor().getNombre(), null, "CLIENTE"), c.getId());
            if (c.getPrincipal() != null && !c.getPrincipal().getAutor().getId().equals(c.getAutor().getId()))
                notificaciones.generar(c.getPrincipal().getAutor().getId(), "EXPERIENCIA_RESPUESTA:" + p.getId() + ":" + c.getId(),
                        "EXPERIENCIA_RESPUESTA", "Respondieron a tu comentario", "Alguien respondió a tu comentario en una experiencia.");
            c.avisoEmitido();
        }
    }
}
