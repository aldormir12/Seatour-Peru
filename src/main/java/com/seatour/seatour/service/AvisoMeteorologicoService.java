package com.seatour.seatour.service;

import com.seatour.seatour.dto.AvisoMeteorologico;
import com.seatour.seatour.dto.EvaluacionMeteorologicaRespuesta;
import com.seatour.seatour.dto.EvaluacionMeteorologicaRespuesta.Clasificacion;
import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.model.SalidaProgramada;
import com.seatour.seatour.model.Usuario;
import com.seatour.seatour.model.ZonaMaritima;
import com.seatour.seatour.model.EstadoSalida;
import com.seatour.seatour.repository.NotificacionRepository;
import com.seatour.seatour.repository.UsuarioRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Objects;
import java.util.TreeSet;

/** Acción manual: consulta fuera de los bloqueos; publica únicamente avisos internos, atómicamente. */
@Service
public class AvisoMeteorologicoService {
    private static final String TIPO = "METEOROLOGIA_ADVERSA";
    private final EvaluacionMeteorologicaService evaluaciones;
    private final SalidaProgramadaService salidas;
    private final UsuarioRepository usuarios;
    private final NotificacionRepository avisos;
    private final NotificacionService notificaciones;
    private final EntityManager entidades;
    private final TransactionTemplate escritura;

    public AvisoMeteorologicoService(EvaluacionMeteorologicaService evaluaciones, SalidaProgramadaService salidas,
            UsuarioRepository usuarios, NotificacionRepository avisos, NotificacionService notificaciones,
            EntityManager entidades, PlatformTransactionManager transacciones) {
        this.evaluaciones = evaluaciones;
        this.salidas = salidas;
        this.usuarios = usuarios;
        this.avisos = avisos;
        this.notificaciones = notificaciones;
        this.entidades = entidades;
        this.escritura = new TransactionTemplate(transacciones);
    }

    @Transactional(readOnly = true)
    public AvisoMeteorologico.Destinatarios destinatarios(Long id, LoginRespuesta actor) {
        var salida = autorizada(id, actor);
        // No se enumeran correos ni otros datos personales. ADMIN solo puede actuar como responsable propio.
        var administradores = usuarios.findByRol_NombreIn(List.of("ADMIN")).stream()
                .filter(Usuario::isActivo).filter(u -> !"ADMIN".equals(actor.rol()) || u.getId().equals(actor.id()))
                .sorted(Comparator.comparing(Usuario::getId)).map(this::persona).toList();
        var operador = salida.getOperador();
        return new AvisoMeteorologico.Destinatarios(administradores,
                operador != null && operador.isActivo() && "OPERADOR".equals(operador.getRol().getNombre())
                        ? persona(operador) : null);
    }

    public AvisoMeteorologico.Resultado actualizar(Long id, AvisoMeteorologico.Solicitud solicitud, LoginRespuesta actor) {
        if (solicitud == null || solicitud.administradorResponsableId() == null || solicitud.administradorResponsableId() <= 0)
            throw error(HttpStatus.BAD_REQUEST, "Selecciona el administrador responsable de este aviso");
        if (actor == null || !("ADMIN".equals(actor.rol()) || "OPERADOR".equals(actor.rol())))
            throw error(HttpStatus.FORBIDDEN, "Acceso denegado");
        if ("ADMIN".equals(actor.rol()) && !actor.id().equals(solicitud.administradorResponsableId()))
            throw error(HttpStatus.FORBIDDEN, "El administrador solicitante es el responsable del aviso");
        // GET y previsualización no pasan por este método. No hay llamadas externas dentro de los bloqueos.
        var evaluacion = evaluaciones.consultar(id, actor);
        return escritura.execute(estado -> publicar(id, solicitud.administradorResponsableId(), actor, evaluacion));
    }

    private AvisoMeteorologico.Resultado publicar(Long id, Long administradorId, LoginRespuesta actor,
            EvaluacionMeteorologicaRespuesta evaluacion) {
        var salida = autorizada(id, actor);
        // Refrescar y bloquear solo para publicar impide avisar con una asignación/horario cambiado durante la consulta.
        entidades.refresh(salida, LockModeType.PESSIMISTIC_WRITE);
        salida = autorizada(id, actor);
        entidades.refresh(salida.getTour());
        var tour = salida.getTour();
        if (!Objects.equals(tour.getId(), evaluacion.tourId()) || !Objects.equals(salida.getFecha(), evaluacion.fecha())
                || !Objects.equals(salida.getHoraSalida(), evaluacion.horaSalida())
                || !Objects.equals(tour.getDuracionMinutos(), evaluacion.duracionMinutos())
                || tour.getZonaMaritima() != evaluacion.zonaMaritima()
                || !Objects.equals(tour.getActividadMaritima() == null ? null : tour.getActividadMaritima().getCodigo(),
                        evaluacion.actividadMaritima() == null ? null : evaluacion.actividadMaritima().codigo())) {
            throw error(HttpStatus.CONFLICT, "La salida cambió durante la consulta. Actualiza la evaluación de nuevo");
        }
        var ids = new TreeSet<Long>();
        ids.add(administradorId);
        if (salida.getOperador() != null) ids.add(salida.getOperador().getId());
        List<AvisoMeteorologico.Persona> destinatarios = new ArrayList<>();
        for (Long usuarioId : ids) {
            var usuario = usuarios.bloquearPorId(usuarioId)
                    .orElseThrow(() -> error(HttpStatus.CONFLICT, "Un destinatario ya no está disponible"));
            entidades.refresh(usuario);
            String rol = usuarioId.equals(administradorId) ? "ADMIN" : "OPERADOR";
            if (!usuario.isActivo() || !rol.equals(usuario.getRol().getNombre()))
                throw error(HttpStatus.CONFLICT, "El administrador y el operador destinatarios deben estar activos y conservar su rol");
            if (usuarioId.equals(actor.id()) && !usuario.getRol().getNombre().equals(actor.rol()))
                throw error(HttpStatus.FORBIDDEN, "Acceso denegado");
            destinatarios.add(persona(usuario));
        }
        var datos = evaluacion.datos();
        String tipo = tipoAviso(evaluacion);
        if (salida.isEsDemo() || (salida.getEstado() != EstadoSalida.PROGRAMADA && salida.getEstado() != EstadoSalida.EN_CURSO)) {
            return new AvisoMeteorologico.Resultado(evaluacion, "SIN_AVISOS", 0, 0, List.copyOf(destinatarios),
                    "No se generan avisos meteorológicos para salidas de demostración, canceladas o finalizadas.");
        }
        var condiciones = evaluacion.mediciones().stream()
                .filter(m -> "FUERA_REFERENCIA_FAVORABLE".equals(m.resultado()))
                .sorted(Comparator.comparing(EvaluacionMeteorologicaRespuesta.Medicion::variable)).toList();
        boolean suficiente = "COMPLETO".equals(datos.estado()) && "COMPLETO".equals(datos.cobertura())
                && datos.horasEsperadas() > 0 && datos.horasCompletas() == datos.horasEsperadas()
                && datos.vigenteHasta() != null && Instant.now().isBefore(datos.vigenteHasta());
        if (!suficiente || evaluacion.clasificacion() != Clasificacion.MENOS_FAVORABLE || condiciones.isEmpty()) {
            if (suficiente && (evaluacion.clasificacion() == Clasificacion.ORIENTATIVA_IDEAL
                    || evaluacion.clasificacion() == Clasificacion.ORIENTATIVA_FAVORABLE)) {
                if (TIPO.equals(tipo)) cerrarEpisodios(id, null);
            }
            return new AvisoMeteorologico.Resultado(evaluacion, "SIN_AVISOS", 0, 0, List.copyOf(destinatarios),
                    !suficiente ? "No se generaron avisos: el pronóstico no es completo y vigente."
                            : "No se detectó una condición fuera de las referencias orientativas que requiera aviso.");
        }
        // Sin valores puntuales ni marcas de consulta: no repetir por fluctuaciones dentro de la misma condición.
        String contexto = id + "|" + evaluacion.tourId() + "|" + evaluacion.fecha() + "|" + evaluacion.horaSalida()
                + "|" + evaluacion.duracionMinutos() + "|" + evaluacion.zonaMaritima() + "|"
                + (evaluacion.actividadMaritima() == null ? "" : evaluacion.actividadMaritima().codigo())
                + "|" + evaluacion.perfil().codigo() + "|" + evaluacion.perfil().criterios()
                + "|" + condiciones.stream().map(EvaluacionMeteorologicaRespuesta.Medicion::variable).toList();
        String clave = tipo + ":" + id + ":" + huella(contexto);
        if (TIPO.equals(tipo)) cerrarEpisodios(id, clave);
        String razones = String.join("; ", condiciones.stream().map(m -> nombreVariable(m.variable())
                + ": " + m.valor() + " " + m.unidad() + " (referencia favorable " + m.comparacion()
                + " " + m.referenciaFavorable() + " " + m.unidad() + ")").toList());
        String mensaje = tour.getNombre() + " · " + salida.getFecha() + " " + salida.getHoraSalida()
                + " (Lima) · " + nombreZona(tour.getZonaMaritima()) + ". " + razones
                + fuenteAviso(evaluacion)
                + ". Aviso orientativo; no confirma un riesgo ni autoriza navegación. Consulta el detalle de la salida.";
        int nuevos = 0, existentes = 0;
        for (var destinatario : destinatarios) {
            if (avisos.findByUsuario_IdAndClaveDeduplicacion(destinatario.id(), clave).isPresent()) existentes++;
            else nuevos++;
            notificaciones.generar(destinatario.id(), clave, tipo, tituloAviso(evaluacion), mensaje);
        }
        return new AvisoMeteorologico.Resultado(evaluacion, nuevos > 0 ? "GENERADOS" : "YA_NOTIFICADO",
                nuevos, existentes, List.copyOf(destinatarios), nuevos > 0
                        ? "Avisos internos generados: " + nuevos + ". Avisos anteriores conservados: " + existentes + "."
                        : "Esta salida y condición ya fueron notificadas a los destinatarios; no se repitieron avisos.");
    }

    protected String tipoAviso(EvaluacionMeteorologicaRespuesta evaluacion) { return TIPO; }
    protected String tituloAviso(EvaluacionMeteorologicaRespuesta evaluacion) {
        return "Condiciones meteorológicas menos favorables";
    }
    protected String fuenteAviso(EvaluacionMeteorologicaRespuesta evaluacion) {
        return ". Pronóstico completo consultado " + evaluacion.datos().consultadoEn();
    }

    private SalidaProgramada autorizada(Long id, LoginRespuesta actor) {
        if (actor == null || !("ADMIN".equals(actor.rol()) || "OPERADOR".equals(actor.rol())))
            throw error(HttpStatus.FORBIDDEN, "Acceso denegado");
        return "ADMIN".equals(actor.rol()) ? salidas.buscarPorId(id) : salidas.buscarPropia(id, actor);
    }
    private void cerrarEpisodios(Long salidaId, String claveActual) {
        String prefijo = TIPO + ":" + salidaId + ":";
        for (var anterior : avisos.buscarMeteorologicasActivas(prefijo + "%", prefijo.length() + 64)) {
            if (!anterior.getClaveDeduplicacion().equals(claveActual)) {
                avisos.cerrarEpisodioMeteorologico(anterior.getId(), anterior.getClaveDeduplicacion(),
                        anterior.getClaveDeduplicacion() + ":HISTORICO:" + anterior.getId());
            }
        }
    }
    private AvisoMeteorologico.Persona persona(Usuario usuario) {
        return new AvisoMeteorologico.Persona(usuario.getId(), usuario.getNombre() + " " + usuario.getApellido(), usuario.getRol().getNombre());
    }
    private String huella(String texto) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(texto.getBytes(StandardCharsets.UTF_8))); }
        catch (NoSuchAlgorithmException ex) { throw new IllegalStateException("SHA-256 no disponible", ex); }
    }
    private String nombreVariable(String variable) {
        return switch (variable) { case "OLEAJE_MAXIMO" -> "Oleaje máximo";
            case "VIENTO_MAXIMO" -> "Viento máximo"; case "VISIBILIDAD_MINIMA" -> "Visibilidad mínima"; default -> variable; };
    }
    private String nombreZona(ZonaMaritima zona) {
        return switch (zona) { case MANCORA -> "Máncora"; case LOS_ORGANOS -> "Los Órganos";
            case EL_NURO -> "El Ñuro"; case CABO_BLANCO -> "Cabo Blanco"; case TALARA -> "Talara"; };
    }
    private ResponseStatusException error(HttpStatus estado, String mensaje) { return new ResponseStatusException(estado, mensaje); }
}
