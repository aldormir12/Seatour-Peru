package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.model.experiencias.*;
import com.seatour.seatour.repository.UsuarioRepository;
import com.seatour.seatour.repository.experiencias.*;
import com.seatour.seatour.service.NotificacionService;
import com.seatour.seatour.service.experiencias.ia.PoliticaModeracionIA;
import com.seatour.seatour.service.experiencias.ia.ProveedorModeracionIA;
import com.seatour.seatour.service.experiencias.ia.PoliticaModeracionConjuntaIA;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@Transactional(propagation = Propagation.MANDATORY)
public class AuditoriaModeracionExperienciaService {
    private final IncidenteExperienciaRepository incidentes;
    private final EventoModeracionExperienciaRepository eventos;
    private final UsuarioRepository usuarios;
    private final HuellaContenidoExperienciaService huellas;
    private final NotificacionService notificaciones;
    private final NotificacionResolucionDenunciaService avisosDenuncias;
    private final PoliticaModeracionIA politica;
    private final PoliticaModeracionConjuntaIA politicaConjunta;
    public AuditoriaModeracionExperienciaService(IncidenteExperienciaRepository incidentes,
            EventoModeracionExperienciaRepository eventos, UsuarioRepository usuarios, HuellaContenidoExperienciaService huellas,
            NotificacionService notificaciones, PoliticaModeracionIA politica, PoliticaModeracionConjuntaIA politicaConjunta,
            NotificacionResolucionDenunciaService avisosDenuncias) {
        this.incidentes = incidentes; this.eventos = eventos; this.usuarios = usuarios; this.huellas = huellas;
        this.notificaciones = notificaciones; this.politica = politica;
        this.politicaConjunta = politicaConjunta;
        this.avisosDenuncias = avisosDenuncias;
    }
    public void cambio(PublicacionExperiencia publicacion, ComentarioExperiencia comentario,
            boolean anterior, boolean nuevo, LoginRespuesta actor, String motivo) {
        registrar(publicacion, comentario, anterior, nuevo, usuarios.getReferenceById(actor.id()),
                EventoModeracionExperiencia.Origen.ADMIN, null, motivo, motivo);
    }
    public void cambioIA(PublicacionExperiencia publicacion, ComentarioExperiencia comentario,
            boolean anterior, boolean nuevo, EvaluacionModeracionIA evaluacion) {
        if (anterior == nuevo) return;
        var categorias = new LinkedHashMap<String, ProveedorModeracionIA.Categoria>();
        evaluacion.getCategorias().forEach((nombre, c) -> categorias.put(nombre,
                new ProveedorModeracionIA.Categoria(c.isMarcada(), c.getPuntuacion(), c.isAplicaTexto(), c.isAplicaImagen())));
        var resultado = new ProveedorModeracionIA.Resultado(evaluacion.getModeloRespuesta(),
                Boolean.TRUE.equals(evaluacion.getMarcado()), categorias);
        if (politica.requiereContextoInterpersonal(resultado, evaluacion.getTipo()))
            throw new IllegalStateException("Las señales interpersonales requieren corroboración contextual antes de sancionar");
        var graves = politica.categoriasGraves(resultado, evaluacion.getTipo());
        if (graves.isEmpty()) throw new IllegalStateException("La ocultación IA requiere un motivo grave confirmado por la política");
        String motivo = graves.stream().map(AuditoriaModeracionExperienciaService::categoriaLegible)
                .collect(Collectors.joining("; "));
        if (evaluacion.getTipo() == EvaluacionModeracionIA.Tipo.IMAGEN)
            motivo = "Imagen de la publicación: " + motivo;
        registrar(publicacion, comentario, anterior, nuevo, null, EventoModeracionExperiencia.Origen.IA, evaluacion,
                motivo + "; OpenAI #" + evaluacion.getId() + "; modelo " + evaluacion.getModeloRespuesta()
                        + "; política " + evaluacion.getPolitica(), motivo);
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
    public void cambioIAConjunta(PublicacionExperiencia p, ComentarioExperiencia c,
            boolean anterior, boolean nuevo, EvaluacionContextualGroq contextual) {
        if (anterior == nuevo) return;
        if (!politicaConjunta.permite(contextual))
            throw new IllegalStateException("La auditoría requiere una infracción conjunta válida");
        registrar(p, c, anterior, nuevo, null, EventoModeracionExperiencia.Origen.IA,
                contextual.getEvaluacion(), politicaConjunta.motivo(contextual),
                politicaConjunta.motivoAutor(contextual));
    }
    private void registrar(PublicacionExperiencia publicacion, ComentarioExperiencia comentario,
            boolean anterior, boolean nuevo, com.seatour.seatour.model.Usuario actor,
            EventoModeracionExperiencia.Origen origen, EvaluacionModeracionIA evaluacion, String motivo, String motivoAutor) {
        if (anterior == nuevo) return;
        boolean ocultoActual = comentario == null ? publicacion.isOculta() : comentario.isOculto();
        if (ocultoActual != nuevo)
            throw new IllegalStateException("La auditoría debe coincidir con la visibilidad efectiva");
        boolean automatica = nuevo && origen == EventoModeracionExperiencia.Origen.IA;
        if (automatica && (actor != null || evaluacion == null))
            throw new IllegalStateException("La sanción IA requiere evaluación y no puede atribuirse a ADMIN");
        if (automatica && eventos.existsByEvaluacionIa_IdAndAccion(evaluacion.getId(), EventoModeracionExperiencia.Accion.OCULTADO))
            throw new IllegalStateException("La evaluación ya tiene una sanción auditada");
        String detalle = motivo == null || motivo.isBlank() ? null : motivo.strip();
        if (nuevo && detalle == null) throw new IllegalArgumentException("La ocultación requiere un motivo para el autor");
        if (nuevo && (motivoAutor == null || motivoAutor.isBlank()))
            throw new IllegalArgumentException("La notificación de ocultación requiere un motivo");
        var incidente = (comentario == null ? incidentes.findByPublicacion_IdAndComentarioIsNull(publicacion.getId())
                : incidentes.findByComentario_Id(comentario.getId())).orElse(null);
        if (automatica && incidente == null)
            incidente = incidentes.saveAndFlush(new IncidenteExperiencia(publicacion, comentario));
        String huella = huellas.calcular(publicacion, comentario);
        long versionContenido = comentario == null ? publicacion.getVersion() : comentario.getVersion();
        if (automatica && incidente.getEstado() == IncidenteExperiencia.Estado.CERRADO) {
            if (huella.equals(incidente.getHuellaRevisada()))
                throw new IllegalStateException("No se puede volver a sancionar una resolución vigente");
            var anteriorReapertura = incidente.getEstado();
            incidente.reabrir();
            eventos.save(new EventoModeracionExperiencia(publicacion, comentario, incidente, null,
                    EventoModeracionExperiencia.Origen.IA, EventoModeracionExperiencia.Accion.REABIERTO,
                    anteriorReapertura, "Nueva sanción IA sobre contenido modificado; " + detalle,
                    comentario == null ? publicacion.getDescripcion() : comentario.getTexto(), huella,
                    versionContenido, anterior, nuevo, evaluacion));
        }
        var evento = eventos.saveAndFlush(new EventoModeracionExperiencia(publicacion, comentario, incidente,
                actor, origen,
                nuevo ? EventoModeracionExperiencia.Accion.OCULTADO : EventoModeracionExperiencia.Accion.RESTAURADO,
                incidente == null ? null : incidente.getEstado(), detalle,
                comentario == null ? publicacion.getDescripcion() : comentario.getTexto(),
                huellas.calcular(publicacion, comentario), comentario == null ? publicacion.getVersion() : comentario.getVersion(),
                anterior, nuevo, evaluacion));
        if (automatica) {
            // Solo una transición efectiva, ya validada y auditada, puede resolver por IA.
            // Mismo bloqueo raíz y transacción MANDATORY que ocultación y notificación.
            var estadoAnterior = incidente.getEstado();
            incidente.cerrar(IncidenteExperiencia.Resolucion.INFRACCION_CONFIRMADA, huella, versionContenido, true);
            eventos.save(new EventoModeracionExperiencia(publicacion, comentario, incidente, null,
                    EventoModeracionExperiencia.Origen.IA, EventoModeracionExperiencia.Accion.CERRADO,
                    estadoAnterior, "Cierre automático por IA; sanción: ocultación; evento #" + evento.getId() + ". Motivo: " + detalle,
                    comentario == null ? publicacion.getDescripcion() : comentario.getTexto(), huella,
                    versionContenido, true, true, evaluacion));
            incidentes.flush();
            Long autorId = comentario == null ? publicacion.getReserva().getCliente().getId() : comentario.getAutor().getId();
            avisosDenuncias.notificarCierre(incidente, autorId);
        }
        // Solo la transición efectiva a oculto avisa. Restaurar y volver a ocultar es un evento nuevo.
        // Comparte transacción con la sanción y la auditoría; el rollback también revierte el aviso.
        if (nuevo) {
            Long autorId = comentario == null ? publicacion.getReserva().getCliente().getId() : comentario.getAutor().getId();
            notificaciones.generar(autorId, "MODERACION_OCULTADO:" + evento.getId(), "MODERACION_OCULTADO",
                    automatica ? "Tu contenido se ha bloqueado automáticamente" : "ADMIN ha ocultado tu contenido",
                    TextoNotificacionModeracion.mensaje(publicacion, comentario, automatica, motivoAutor));
        }
    }
    private static String categoriaLegible(String categoria) {
        return Map.ofEntries(
                Map.entry("harassment", "acoso"), Map.entry("harassment/threatening", "acoso con amenaza"),
                Map.entry("hate", "odio"), Map.entry("hate/threatening", "odio con amenaza"),
                Map.entry("illicit", "actividad ilícita"), Map.entry("illicit/violent", "actividad ilícita violenta"),
                Map.entry("self-harm", "autolesión"), Map.entry("self-harm/intent", "intención de autolesión"),
                Map.entry("self-harm/instructions", "instrucciones de autolesión"),
                Map.entry("sexual", "contenido sexual"), Map.entry("sexual/minors", "contenido sexual con menores"),
                Map.entry("violence", "violencia"), Map.entry("violence/graphic", "violencia gráfica"))
                .getOrDefault(categoria, categoria);
    }
}
