package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.model.Notificacion;
import com.seatour.seatour.model.Usuario;
import com.seatour.seatour.model.experiencias.PublicacionExperiencia;
import com.seatour.seatour.repository.NotificacionRepository;
import com.seatour.seatour.repository.UsuarioRepository;
import com.seatour.seatour.repository.experiencias.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

@Service
@Transactional(propagation = Propagation.MANDATORY)
public class AgrupacionAvisoExperienciaService {
    public static final String ME_GUSTA = "EXPERIENCIA_ME_GUSTA";
    public static final String COMENTARIO = "EXPERIENCIA_COMENTARIO";
    private final NotificacionRepository notificaciones;
    private final UsuarioRepository usuarios;
    private final PublicacionExperienciaRepository publicaciones;
    private final MeGustaExperienciaRepository likes;
    private final ComentarioExperienciaRepository comentarios;

    public AgrupacionAvisoExperienciaService(NotificacionRepository notificaciones, UsuarioRepository usuarios,
            PublicacionExperienciaRepository publicaciones, MeGustaExperienciaRepository likes,
            ComentarioExperienciaRepository comentarios) {
        this.notificaciones = notificaciones; this.usuarios = usuarios; this.publicaciones = publicaciones;
        this.likes = likes; this.comentarios = comentarios;
    }
    private record Grupo(Long publicacionId, String tipo) {}

    /** Consolida tambien las claves historicas por evento antes de paginar o contar. */
    public void normalizarUsuario(Long usuarioId) {
        var usuario = usuarios.bloquearPorId(usuarioId).orElseThrow();
        var grupos = new LinkedHashMap<Grupo, List<Notificacion>>();
        for (var aviso : notificaciones.buscarSociales(usuarioId)) {
            var id = aviso.getPublicacionExperienciaId();
            if (id == null) { notificaciones.delete(aviso); continue; }
            grupos.computeIfAbsent(new Grupo(id, aviso.getTipo()), clave -> new ArrayList<>()).add(aviso);
        }
        for (var entrada : grupos.entrySet()) {
            var grupo = entrada.getKey();
            var publicacion = publicaciones.findById(grupo.publicacionId()).orElse(null);
            reconciliar(usuario, publicacion, grupo.tipo(), entrada.getValue(), false);
        }
        notificaciones.flush();
    }

    /** La publicacion ya esta bloqueada por el servicio que registra la interaccion. */
    public void actualizar(PublicacionExperiencia publicacion, String tipo, boolean nuevaActividad) {
        var autorId = publicacion.getReserva().getCliente().getId();
        var usuario = usuarios.bloquearPorId(autorId).orElseThrow();
        var existentes = notificaciones.buscarSociales(autorId).stream()
                .filter(n -> tipo.equals(n.getTipo()) && publicacion.getId().equals(n.getPublicacionExperienciaId())).toList();
        if (existentes.isEmpty() && !nuevaActividad) return;
        reconciliar(usuario, publicacion, tipo, existentes, nuevaActividad);
        notificaciones.flush();
    }

    private void reconciliar(Usuario destinatario, PublicacionExperiencia publicacion, String tipo,
            List<Notificacion> existentes, boolean nuevaActividad) {
        // Conservar avisos históricos de actividad que ya fue pública; no incorporar actividad retenida.
        if (publicacion != null && publicacion.getEliminadaEn() == null && !publicacion.isOculta() && publicacion.isRetenidaIA()) return;
        if (publicacion == null || publicacion.getEliminadaEn() != null || publicacion.isOculta()
                || !destinatario.getId().equals(publicacion.getReserva().getCliente().getId())) {
            notificaciones.deleteAll(existentes); return;
        }
        var participantes = ME_GUSTA.equals(tipo)
                ? likes.participantesAviso(publicacion.getId(), destinatario.getId())
                : comentarios.participantesAviso(publicacion.getId(), destinatario.getId());
        if (participantes.isEmpty()) { notificaciones.deleteAll(existentes); return; }
        var ids = participantes.stream().map(ParticipanteAvisoExperiencia::getUsuarioId).collect(Collectors.toSet());
        boolean pendiente = nuevaActividad || existentes.stream()
                .anyMatch(n -> !n.isLeida() && eventoVigente(n, ids, destinatario.getId()));
        Instant lectura = pendiente ? null : existentes.stream().map(Notificacion::getLeidaEn)
                .filter(Objects::nonNull).max(Comparator.naturalOrder()).orElse(Instant.now());
        Instant actividad = participantes.getFirst().getActividad();
        String clave = tipo + ":" + publicacion.getId() + ":GRUPO";
        var grupo = existentes.stream().filter(n -> clave.equals(n.getClaveDeduplicacion())).findFirst()
                .orElse(existentes.isEmpty() ? null : existentes.getFirst());
        for (var aviso : existentes) if (aviso != grupo) notificaciones.delete(aviso);
        // Elimina las claves antiguas antes de guardar la unica clave del grupo.
        notificaciones.flush();
        String mensaje = mensaje(participantes, tipo);
        if (grupo == null) grupo = new Notificacion(destinatario, clave, tipo, titulo(tipo), mensaje);
        grupo.actualizarGrupoExperiencia(clave, titulo(tipo), mensaje, actividad, lectura);
        notificaciones.save(grupo);
    }

    private boolean eventoVigente(Notificacion aviso, Set<Long> participantes, Long autorId) {
        String evento = aviso.getClaveDeduplicacion().split(":")[2];
        if ("GRUPO".equals(evento)) return true;
        Long id = Long.valueOf(evento);
        if (ME_GUSTA.equals(aviso.getTipo())) return participantes.contains(id);
        return comentarios.findByIdAndPublicacion_Id(id, aviso.getPublicacionExperienciaId())
                .filter(c -> c.getEliminadaEn() == null && !c.isOculto() && !c.isRetenidaIA()
                        && !autorId.equals(c.getAutor().getId()) && participantes.contains(c.getAutor().getId())).isPresent();
    }

    private String titulo(String tipo) {
        return ME_GUSTA.equals(tipo) ? "Me gusta en tu experiencia" : "Comentarios en tu experiencia";
    }
    private String nombre(ParticipanteAvisoExperiencia participante) {
        return (participante.getNombre() + " " + Objects.toString(participante.getApellido(), "")).strip();
    }
    private String mensaje(List<ParticipanteAvisoExperiencia> participantes, String tipo) {
        int cantidad = participantes.size();
        String nombres = nombre(participantes.getFirst());
        if (cantidad == 2) nombres += " y " + nombre(participantes.get(1));
        else if (cantidad > 2) nombres += ", " + nombre(participantes.get(1)) + " y "
                + (cantidad == 3 ? "otra persona" : "otras " + (cantidad - 2) + " personas");
        return nombres + (ME_GUSTA.equals(tipo)
                ? (cantidad == 1 ? " le dio me gusta a tu publicaci\u00f3n" : " dieron me gusta a tu publicaci\u00f3n")
                : (cantidad == 1 ? " coment\u00f3 tu publicaci\u00f3n" : " comentaron tu publicaci\u00f3n"));
    }
}
