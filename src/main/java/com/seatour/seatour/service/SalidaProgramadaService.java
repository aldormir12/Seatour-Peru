package com.seatour.seatour.service;

import com.seatour.seatour.dto.DisponibilidadRecursosRespuesta;
import com.seatour.seatour.dto.SalidaProgramadaLote;
import com.seatour.seatour.model.*;
import com.seatour.seatour.repository.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.time.*;
import java.util.List;
import org.springframework.context.ApplicationEventPublisher;

@Service
@Transactional(readOnly = true)
public class SalidaProgramadaService {
    private static final ZoneId ZONA = ZoneId.of("America/Lima");
    private final SalidaProgramadaRepository salidas;
    private final TourRepository tours;
    private final EmbarcacionRepository embarcaciones;
    private final ReservaRepository reservas;
    private final UsuarioRepository usuarios;
    private final ModoDemoService modoDemo;
    private final NotificacionService notificaciones;
    private final ApplicationEventPublisher eventos;

    public SalidaProgramadaService(SalidaProgramadaRepository salidas, TourRepository tours,
            EmbarcacionRepository embarcaciones, ReservaRepository reservas, UsuarioRepository usuarios, ModoDemoService modoDemo,
            NotificacionService notificaciones, ApplicationEventPublisher eventos) {
        this.salidas = salidas;
        this.tours = tours;
        this.embarcaciones = embarcaciones;
        this.reservas = reservas;
        this.usuarios = usuarios;
        this.modoDemo = modoDemo;
        this.notificaciones = notificaciones;
        this.eventos = eventos;
    }

    public List<SalidaProgramada> listarTodas() { return ordenarGestion(salidas.findAll()); }

    private static int prioridadListado(SalidaProgramada salida) {
        return salida.getEstado() == EstadoSalida.EN_CURSO ? 0 : salida.getEstado() == EstadoSalida.PROGRAMADA ? 1 : 2;
    }
    private static List<SalidaProgramada> ordenarGestion(List<SalidaProgramada> lista) {
        var fecha = java.util.Comparator.comparing(SalidaProgramada::getFecha)
                .thenComparing(SalidaProgramada::getHoraSalida).thenComparing(SalidaProgramada::getId);
        return lista.stream().sorted((a, b) -> {
            int grupo = Integer.compare(prioridadListado(a), prioridadListado(b));
            return grupo != 0 ? grupo : (prioridadListado(a) == 2 ? fecha.reversed() : fecha).compare(a, b);
        }).toList();
    }

    public List<SalidaProgramada> listarDemo() {
        return modoDemo.activo() ? salidas.listarDemo() : List.of();
    }

    private SalidaProgramada accesible(SalidaProgramada salida) {
        if (salida.isEsDemo() && !modoDemo.activo())
            throw error(HttpStatus.NOT_FOUND, "Salida no encontrada");
        return salida;
    }


    public List<SalidaProgramada> listarPropias(com.seatour.seatour.dto.LoginRespuesta actor) {
        if (!"OPERADOR".equals(actor.rol())) throw error(HttpStatus.FORBIDDEN, "Acceso denegado");
        return ordenarGestion(salidas.listarPropiasVisibles(actor.id(), modoDemo.activo()));
    }

    public SalidaProgramada buscarPropia(Long id, com.seatour.seatour.dto.LoginRespuesta actor) {
        var salida = buscarPorId(id);
        validarPropietario(salida, actor);
        return salida;
    }

    private void validarPropietario(SalidaProgramada salida, com.seatour.seatour.dto.LoginRespuesta actor) {
        accesible(salida);
        if (!"OPERADOR".equals(actor.rol()) || salida.getOperador() == null
                || !salida.getOperador().getId().equals(actor.id()))
            throw error(HttpStatus.NOT_FOUND, "Salida no encontrada");
    }

    @Transactional
    public SalidaProgramada cambiarEstadoAutorizado(Long id, EstadoSalida destino, String motivo,
            com.seatour.seatour.dto.LoginRespuesta actor) {
        if ("OPERADOR".equals(actor.rol())) {
            validarPropietario(bloquear(id), actor);
            if (destino != EstadoSalida.EN_CURSO && destino != EstadoSalida.COMPLETADA)
                throw error(HttpStatus.FORBIDDEN, "El operador solo puede iniciar o completar sus salidas");
        } else if (!"ADMIN".equals(actor.rol())) {
            throw error(HttpStatus.FORBIDDEN, "Acceso denegado");
        }
        return cambiarEstado(id, destino, motivo);
    }

    public boolean tieneReservas(Long id) { return reservas.existsBySalidaId(id); }
    public boolean cambioOperativoConsumido(Long id) { return buscarPorId(id).isCambioOperativoConsumido(); }
    public long pasajerosReservados(Long id) { return reservas.pasajerosActivos(id, EstadoReserva.CANCELADA); }

    public SalidaProgramada buscarPorId(Long id) {
        validarId(id);
        return accesible(salidas.buscarIncluyendoDemo(id).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Salida no encontrada")));
    }

    public List<SalidaProgramada> listarPorTour(Long tourId) {
        validarExistenciaTour(tourId);
        return salidas.findByTourIdOrderByFechaAscHoraSalidaAsc(tourId);
    }

    public List<SalidaProgramada> listarDisponiblesPorTour(Long tourId) {
        validarExistenciaTour(tourId);
        var ahora = LocalDateTime.now(ZONA).plusHours(2);
        return salidas.buscarSalidasDisponiblesPorTour(tourId, EstadoSalida.PROGRAMADA,
                ahora.toLocalDate(), ahora.toLocalTime());
    }

    public List<com.seatour.seatour.dto.EmbarcacionRespuesta> listarEmbarcacionesActivas() {
        return embarcaciones.findAllByOrderByNombreAscIdAsc().stream()
                .filter(e -> Boolean.TRUE.equals(e.getActivo()))
                .map(com.seatour.seatour.dto.EmbarcacionRespuesta::desde).toList();
    }

    public DisponibilidadRecursosRespuesta consultarDisponibilidad(Long tourId, LocalDate fecha, LocalTime horaSalida) {
        validarId(tourId);
        var propuesta = new SalidaProgramada();
        propuesta.setFecha(fecha);
        propuesta.setHoraSalida(horaSalida);
        validarHorario(propuesta, false);
        validarAnticipacionCreacion(propuesta);
        propuesta.setTour(tours.findById(tourId)
                .orElseThrow(() -> error(HttpStatus.NOT_FOUND, "El tour indicado no existe")));
        validarTour(propuesta.getTour());
        var finTour = fin(propuesta);
        var finEmbarcacion = finOperativo(propuesta);

        // Una lectura con relaciones cargadas: todos los tours y todas las fechas.
        // No limitar al mismo día: también pueden ocuparlo recorridos anteriores.
        var existentes = salidas.findAll();
        var porOperador = existentes.stream().filter(s -> s.getOperador() != null)
                .collect(java.util.stream.Collectors.groupingBy(s -> s.getOperador().getId()));
        var porEmbarcacion = existentes.stream()
                .collect(java.util.stream.Collectors.groupingBy(s -> s.getEmbarcacion().getId()));
        var operadores = usuarios.findByRol_NombreIn(List.of("OPERADOR")).stream()
                .sorted(java.util.Comparator.comparing(Usuario::getNombre)
                        .thenComparing(Usuario::getApellido).thenComparing(Usuario::getId))
                .map(operador -> {
                    var conflicto = operador.isActivo() ? buscarSolapamiento(propuesta,
                            porOperador.getOrDefault(operador.getId(), List.of()), null, false) : null;
                    String motivo = !operador.isActivo() ? "El operador responsable debe estar activo"
                            : conflicto == null ? null : motivoConflictoOperador(conflicto);
                    return new DisponibilidadRecursosRespuesta.Operador(operador.getId(), operador.getNombre(),
                            operador.getApellido(), operador.isActivo(), motivo == null,
                            operador.isActivo() && conflicto != null, motivo);
                }).toList();
        var barcos = embarcaciones.findAllByOrderByNombreAscIdAsc().stream().map(embarcacion -> {
            String motivo = motivoEmbarcacionNoOperativa(embarcacion);
            var conflicto = motivo == null ? buscarSolapamiento(propuesta,
                    porEmbarcacion.getOrDefault(embarcacion.getId(), List.of()), null, true) : null;
            if (conflicto != null) motivo = motivoConflictoEmbarcacion(conflicto);
            return new DisponibilidadRecursosRespuesta.Embarcacion(embarcacion.getId(), embarcacion.getNombre(),
                    embarcacion.getCapacidad(), Boolean.TRUE.equals(embarcacion.getActivo()), motivo == null,
                    conflicto != null, motivo);
        }).toList();
        return new DisponibilidadRecursosRespuesta(tourId, inicio(propuesta), finTour, finEmbarcacion,
                ZONA.getId(), operadores, barcos);
    }

    @Transactional
    public SalidaProgramada crear(SalidaProgramada salida) {
        prepararCreacion(salida);
        var guardada = salidas.saveAndFlush(salida);
        avisarCambioDemo(guardada);
        return guardada;
    }

    private void prepararCreacion(SalidaProgramada salida) {
        if (salida != null) {
            if (salida.isEsDemo()) modoDemo.exigirActivo();
            salida.setEsDemo(modoDemo.activo());
        }
        boolean bypassDemo = salida != null && salida.isEsDemo();
        validarDatos(salida, true, bypassDemo);
        if (salida.getId() != null) throw error(HttpStatus.BAD_REQUEST, "Una salida nueva no debe incluir ID");
        validarAnticipacionCreacion(salida, bypassDemo);
        validarEstadoEstructural(salida);
        cargarAsignacion(salida, true);
        salida.setEstado(EstadoSalida.PROGRAMADA);
        salida.setMotivoReprogramacion(null);
        validarSolapamientos(salida, null, bypassDemo);
        asignarOperador(salida, null, bypassDemo);
        validarAnticipacionCreacion(salida, bypassDemo);
    }

    @Transactional
    public List<SalidaProgramada> crearLote(SalidaProgramadaLote datos) {
        if (datos == null || datos.salidas() == null || datos.salidas().isEmpty() || datos.salidas().size() > 100)
            throw error(HttpStatus.BAD_REQUEST, "Incluye entre 1 y 100 salidas en el lote");
        validarId(datos.tourId());
        // Mismo orden que la creación individual: tour, embarcaciones, operadores.
        // Prebloquear todos los recursos en orden de ID evita invertir el orden entre lotes.
        tours.bloquearPorId(datos.tourId())
                .orElseThrow(() -> error(HttpStatus.NOT_FOUND, "El tour indicado no existe"));
        var propuestas = new java.util.ArrayList<SalidaProgramada>();
        for (int i = 0; i < datos.salidas().size(); i++) {
            var fila = datos.salidas().get(i);
            int numero = i + 1;
            if (fila == null) throw new SalidaLoteException(HttpStatus.BAD_REQUEST, numero, "Los datos de la fila son obligatorios");
            try {
                validarId(fila.embarcacionId());
                validarId(fila.operadorId());
                if (fila.fecha() == null || fila.horaSalida() == null)
                    throw error(HttpStatus.BAD_REQUEST, "La fecha y hora de salida son obligatorias");
                var propuesta = new SalidaProgramada();
                propuesta.setEsDemo(datos.esDemo());
                propuesta.setFecha(LocalDate.parse(fila.fecha()));
                propuesta.setHoraSalida(LocalTime.parse(fila.horaSalida()));
                var tour = new Tour();
                tour.setId(datos.tourId());
                propuesta.setTour(tour);
                var barco = new Embarcacion();
                barco.setId(fila.embarcacionId());
                propuesta.setEmbarcacion(barco);
                var operador = new Usuario();
                operador.setId(fila.operadorId());
                propuesta.setOperador(operador);
                propuestas.add(propuesta);
            } catch (DateTimeException ex) {
                throw new SalidaLoteException(HttpStatus.BAD_REQUEST, numero, "Fecha u hora inválida. Usa YYYY-MM-DD y HH:mm");
            } catch (ResponseStatusException ex) {
                throw errorDeFila(numero, ex);
            }
        }
        for (Long id : propuestas.stream().map(s -> s.getEmbarcacion().getId()).distinct().sorted().toList()) {
            int fila = primeraFilaConRecurso(propuestas, id, true);
            try {
                embarcaciones.bloquearPorId(id).orElseThrow(() ->
                        new SalidaLoteException(HttpStatus.NOT_FOUND, fila, "La embarcación indicada no existe"));
            } catch (org.springframework.dao.DataAccessException ex) {
                throw conflictoConcurrente(fila);
            }
        }
        for (Long id : propuestas.stream().map(s -> s.getOperador().getId()).distinct().sorted().toList()) {
            int fila = primeraFilaConRecurso(propuestas, id, false);
            try {
                usuarios.bloquearPorId(id).orElseThrow(() ->
                        new SalidaLoteException(HttpStatus.NOT_FOUND, fila, "El operador indicado no existe"));
            } catch (org.springframework.dao.DataAccessException ex) {
                throw conflictoConcurrente(fila);
            }
        }
        var preparadas = new java.util.ArrayList<SalidaProgramada>();
        for (int i = 0; i < propuestas.size(); i++) {
            var propuesta = propuestas.get(i);
            try {
                // La misma preparación individual decide esDemo desde el estado del servidor.
                // El filtro de modo demo mantiene ese estado estable hasta finalizar la transacción.
                prepararCreacion(propuesta);
                if (!propuesta.isEsDemo()) for (boolean barco : List.of(true, false)) {
                    var mismas = preparadas.stream().filter(otra -> barco
                            ? otra.getEmbarcacion().getId().equals(propuesta.getEmbarcacion().getId())
                            : otra.getOperador().getId().equals(propuesta.getOperador().getId())).toList();
                    var conflicto = buscarSolapamiento(propuesta, mismas, null, barco);
                    if (conflicto != null) throw new SalidaLoteException(HttpStatus.CONFLICT, i + 1,
                            "La " + (barco ? "embarcación" : "asignación del operador") + " se solapa con la fila "
                                    + (preparadas.indexOf(conflicto) + 1) + (barco ? "; incluye 60 minutos adicionales de ocupación" : ""));
                }
                preparadas.add(propuesta);
            } catch (ResponseStatusException ex) {
                throw errorDeFila(i + 1, ex);
            } catch (org.springframework.dao.DataAccessException ex) {
                throw conflictoConcurrente(i + 1);
            }
        }
        for (int i = 0; i < preparadas.size(); i++) {
            try {
                validarAnticipacionCreacion(preparadas.get(i));
                salidas.saveAndFlush(preparadas.get(i));
            } catch (ResponseStatusException ex) {
                throw errorDeFila(i + 1, ex);
            } catch (org.springframework.dao.DataAccessException ex) {
                throw conflictoConcurrente(i + 1);
            }
        }
        // Todos los bloqueos permanecen hasta el commit. Una excepción Runtime revierte todo el lote.
        var demos = preparadas.stream().filter(SalidaProgramada::isEsDemo).map(SalidaProgramada::getId).toList();
        if (!demos.isEmpty()) eventos.publishEvent(new SalidasDemoModificadas(demos));
        return preparadas;
    }

    private int primeraFilaConRecurso(List<SalidaProgramada> propuestas, Long id, boolean barco) {
        for (int i = 0; i < propuestas.size(); i++) {
            Long recurso = barco ? propuestas.get(i).getEmbarcacion().getId() : propuestas.get(i).getOperador().getId();
            if (id.equals(recurso)) return i + 1;
        }
        throw new IllegalStateException("Recurso ajeno al lote");
    }

    private SalidaLoteException errorDeFila(int fila, ResponseStatusException error) {
        return new SalidaLoteException(HttpStatus.valueOf(error.getStatusCode().value()), fila,
                error.getStatusCode().is5xxServerError() || error.getReason() == null
                        ? "No se pudo validar la salida" : error.getReason());
    }

    private SalidaLoteException conflictoConcurrente(int fila) {
        return new SalidaLoteException(HttpStatus.CONFLICT, fila,
                "No se pudo confirmar la disponibilidad del recurso. Actualiza la consulta e inténtalo nuevamente");
    }

    @Transactional
    public SalidaProgramada actualizar(Long id, SalidaProgramada datos) {
        var existente = bloquear(id);
        if (existente.getEstado() != EstadoSalida.PROGRAMADA)
            throw error(HttpStatus.CONFLICT, "Solo se puede reprogramar una salida PROGRAMADA");
        if (datos == null) throw error(HttpStatus.BAD_REQUEST, "Los datos de la salida son obligatorios");
        datos.setEsDemo(existente.isEsDemo());
        datos.setCuposDisponibles(existente.getCuposDisponibles());
        validarDatos(datos, false);
        validarEstadoEstructural(datos);
        boolean conReservas = reservas.existsBySalidaId(id);
        var anterior = inicio(existente);
        var nueva = inicio(datos);
        String embarcacionAnterior = referenciaEmbarcacion(existente.getEmbarcacion());
        boolean cambiaEmbarcacion = !existente.getEmbarcacion().getId().equals(datos.getEmbarcacion().getId());
        boolean cambiaHorario = !nueva.equals(anterior);
        boolean cambiaOperador = !java.util.Objects.equals(
                existente.getOperador() == null ? null : existente.getOperador().getId(),
                datos.getOperador() == null ? null : datos.getOperador().getId());
        boolean soloCambiaOperador = cambiaOperador && !cambiaHorario && !cambiaEmbarcacion;
        long pasajeros = pasajerosReservados(id);
        if (pasajeros > 0 && (cambiaHorario || cambiaEmbarcacion)) validarCambioOperativo(existente);
        if (cambiaEmbarcacion && pasajeros > 0)
            throw error(HttpStatus.CONFLICT, "Con reservas activas utiliza la acción específica Cambiar embarcación");
        if (conReservas) {
            if (!existente.getTour().getId().equals(datos.getTour().getId()))
                throw error(HttpStatus.CONFLICT, "No se puede cambiar el tour de una salida con reservas");
            var original = existente.getFechaOriginal() == null ? anterior
                    : LocalDateTime.of(existente.getFechaOriginal(), existente.getHoraOriginal());
            if ((cambiaHorario && !nueva.isAfter(anterior)) || (!cambiaHorario && !cambiaEmbarcacion && !cambiaOperador))
                throw error(HttpStatus.CONFLICT, "Una salida con reservas solo puede moverse hacia adelante");
            if (cambiaHorario && nueva.isAfter(original.plusHours(72)))
                throw error(HttpStatus.CONFLICT, "La reprogramación no puede superar 72 horas del horario original: "
                        + original.plusHours(72) + " (America/Lima)");
            if (!soloCambiaOperador && (datos.getMotivoReprogramacion() == null || !java.util.Set.of(
                    "CONDICIONES_MARITIMAS", "AUTORIDAD_MARITIMA", "FALLA_TECNICA",
                    "SEGURIDAD_OPERATIVA", "FUERZA_MAYOR").contains(datos.getMotivoReprogramacion())))
                throw error(HttpStatus.BAD_REQUEST, "Selecciona un motivo válido: CONDICIONES_MARITIMAS, AUTORIDAD_MARITIMA, FALLA_TECNICA, SEGURIDAD_OPERATIVA o FUERZA_MAYOR");
            validarOcupacion(existente);
            if (cambiaHorario) {
                existente.setFechaOriginal(original.toLocalDate());
                existente.setHoraOriginal(original.toLocalTime());
            }
        }
        cargarAsignacion(datos, cambiaEmbarcacion);
        if (cambiaEmbarcacion) {
            if (pasajeros < 0 || pasajeros > datos.getEmbarcacion().getCapacidad())
                throw error(HttpStatus.CONFLICT, "La nueva embarcación no tiene capacidad para los " + pasajeros + " pasajeros reservados");
            datos.setCuposDisponibles(Math.toIntExact(datos.getEmbarcacion().getCapacidad() - pasajeros));
        }
        validarSolapamientos(datos, id);
        asignarOperador(datos, id);
        if (pasajeros > 0 && cambiaHorario) existente.consumirCambioOperativo();
        if (conReservas && !soloCambiaOperador) existente.setMotivoReprogramacion(datos.getMotivoReprogramacion());
        if (!nueva.equals(anterior)) {
            existente.setFechaAnterior(existente.getFecha());
            existente.setHoraAnterior(existente.getHoraSalida());
            existente.setMotivoReprogramacion(conReservas ? datos.getMotivoReprogramacion() : null);
        }
        existente.setFecha(datos.getFecha());
        existente.setHoraSalida(datos.getHoraSalida());
        existente.setCuposDisponibles(datos.getCuposDisponibles());
        existente.setTour(datos.getTour());
        existente.setEmbarcacion(datos.getEmbarcacion());
        existente.setOperador(datos.getOperador());
        var guardada = salidas.saveAndFlush(existente);
        avisarCambioDemo(guardada);
        if (!guardada.isEsDemo() && (cambiaHorario || cambiaEmbarcacion)) {
            var afectadas = reservas.findBySalidaIdOrderByIdAsc(id).stream().filter(this::reservaActiva).toList();
            if (cambiaHorario) afectadas.forEach(r -> r.habilitarCancelacionPorReprogramacion(nueva));
            String tipo = cambiaHorario ? "SALIDA_REPROGRAMADA" : "EMBARCACION_CAMBIADA";
            String evento = tipo + ":" + id + ":" + java.util.UUID.randomUUID();
            String mensaje = "Salida #" + id + " — " + guardada.getTour().getNombre() + ". "
                    + "Antes: " + horarioNotificacion(anterior) + "; embarcación " + embarcacionAnterior + ". "
                    + "Ahora: " + horarioNotificacion(nueva) + "; embarcación " + referenciaEmbarcacion(guardada.getEmbarcacion()) + ". "
                    + "Motivo: " + motivoNotificacion(guardada.getMotivoReprogramacion()) + ". "
                    + (cambiaHorario ? "Puedes cancelar hasta antes del " + horarioNotificacion(nueva.minusHours(2))
                        + ". Si no cancelas, tu reserva sigue vigente automáticamente."
                        : "El horario se mantiene; este cambio no concede un nuevo plazo excepcional de cancelación.");
            notificarClientes(afectadas, evento, tipo, cambiaHorario ? "Salida reprogramada" : "Cambio de embarcación", mensaje);
        }
        return guardada;
    }

    @Transactional
    public void eliminar(Long id) {
        var salida = bloquearSinReservas(id);
        salidas.delete(salida);
        avisarCambioDemo(salida);
        salidas.flush();
    }

    @Transactional
    public SalidaProgramada cambiarEmbarcacion(Long id, Long embarcacionId, String motivo) {
        validarId(embarcacionId);
        if (motivo == null || !java.util.Set.of("FALLA_TECNICA", "SEGURIDAD_OPERATIVA").contains(motivo))
            throw error(HttpStatus.BAD_REQUEST, "El motivo es obligatorio: FALLA_TECNICA o SEGURIDAD_OPERATIVA");
        var salida = bloquear(id);
        if (salida.getEstado() != EstadoSalida.PROGRAMADA)
            throw error(HttpStatus.CONFLICT, "Solo se puede cambiar la embarcación de una salida PROGRAMADA");
        Long anterior = salida.getEmbarcacion().getId();
        String embarcacionAnterior = referenciaEmbarcacion(salida.getEmbarcacion());
        if (anterior.equals(embarcacionId))
            throw error(HttpStatus.BAD_REQUEST, "Selecciona una embarcación diferente");
        long pasajeros = pasajerosReservados(id);
        if (pasajeros > 0) validarCambioOperativo(salida);
        var propuesta = new SalidaProgramada();
        propuesta.setEsDemo(salida.isEsDemo());
        propuesta.setFecha(salida.getFecha());
        propuesta.setHoraSalida(salida.getHoraSalida());
        propuesta.setTour(salida.getTour());
        var nueva = new Embarcacion();
        nueva.setId(embarcacionId);
        propuesta.setEmbarcacion(nueva);
        validarDatos(propuesta, true);
        cargarAsignacion(propuesta, true);
        if (pasajeros < 0 || pasajeros > propuesta.getEmbarcacion().getCapacidad())
            throw error(HttpStatus.CONFLICT, "La nueva embarcación no admite los " + pasajeros + " pasajeros con reservas activas");
        validarSolapamientos(propuesta, id);
        if (pasajeros > 0) salida.consumirCambioOperativo();
        salida.setEmbarcacion(propuesta.getEmbarcacion());
        salida.setCuposDisponibles(Math.toIntExact(propuesta.getEmbarcacion().getCapacidad() - pasajeros));
        salida.registrarCambioEmbarcacion(anterior, embarcacionId, motivo, LocalDateTime.now(ZONA));
        var guardada = salidas.saveAndFlush(salida);
        avisarCambioDemo(guardada);
        if (!guardada.isEsDemo()) {
            var afectadas = reservas.findBySalidaIdOrderByIdAsc(id).stream().filter(this::reservaActiva).toList();
            notificarClientes(afectadas, "EMBARCACION_CAMBIADA:" + id + ":" + java.util.UUID.randomUUID(),
                    "EMBARCACION_CAMBIADA", "Cambio de embarcación",
                    "Salida #" + id + " — " + guardada.getTour().getNombre() + ". Antes: " + embarcacionAnterior
                    + ". Ahora: " + referenciaEmbarcacion(guardada.getEmbarcacion()) + ". Horario sin cambios: "
                    + horarioNotificacion(inicio(guardada)) + ". Motivo: " + motivoNotificacion(motivo)
                    + ". Este cambio no concede un nuevo plazo excepcional de cancelación. Tu reserva continúa vigente.");
        }
        return guardada;
    }

    @Transactional
    public SalidaProgramada cambiarEstado(Long id, EstadoSalida destino) {
        return cambiarEstado(id, destino, null);
    }

    @Transactional
    public SalidaProgramada cambiarEstado(Long id, EstadoSalida destino, String motivoCancelacion) {
        return cambiarEstado(id, destino, motivoCancelacion, false);
    }

    public List<Long> listarPendientesDeInicio() {
        var ahora = LocalDateTime.now(ZONA);
        return salidas.buscarPendientesDeInicio(ahora.toLocalDate(), ahora.toLocalTime());
    }

    public List<Long> listarEnCursoParaCierre() {
        return salidas.buscarEnCursoParaCierre();
    }

    @Transactional
    public void finalizarAutomaticamente(Long id) {
        // El cierre manual y automatico comparten el bloqueo y la transicion existente.
        var salida = salidas.bloquearPorId(id).orElse(null);
        if (salida == null || salida.isEsDemo() || salida.getEstado() != EstadoSalida.EN_CURSO
                || LocalDateTime.now(ZONA).isBefore(fin(salida))) return;
        cambiarEstado(id, EstadoSalida.COMPLETADA, null, false);
    }

    @Transactional
    public void iniciarAutomaticamente(Long id) {
        // Revalidar bajo el mismo bloqueo usado por reservas y modificaciones.
        var salida = salidas.bloquearPorId(id).orElse(null);
        if (salida == null || salida.isEsDemo() || salida.getEstado() != EstadoSalida.PROGRAMADA
                || LocalDateTime.now(ZONA).isBefore(inicio(salida))) return;
        // Bajo el bloqueo de salida compartido con crear/editar/cancelar reservas.
        // Existencia, no suma de pasajeros: una reserva pendiente también cuenta.
        if (!reservas.existsBySalidaIdAndEstadoIn(id, List.of(EstadoReserva.PENDIENTE, EstadoReserva.CONFIRMADA))) {
            salida.setEstado(EstadoSalida.NO_REALIZADA);
            salidas.saveAndFlush(salida);
            return;
        }
        cambiarEstado(id, EstadoSalida.EN_CURSO, null, true);
    }

    private SalidaProgramada cambiarEstado(Long id, EstadoSalida destino, String motivoCancelacion,
            boolean inicioAutomatico) {
        if (destino == null) throw error(HttpStatus.BAD_REQUEST, "El estado es obligatorio");
        if (motivoCancelacion != null && !java.util.Set.of(
                "CONDICIONES_MARITIMAS", "AUTORIDAD_MARITIMA", "FALLA_TECNICA",
                "SEGURIDAD_OPERATIVA", "FUERZA_MAYOR").contains(motivoCancelacion))
            throw error(HttpStatus.BAD_REQUEST, "Motivo de cancelación inválido. Valores permitidos: CONDICIONES_MARITIMAS, AUTORIDAD_MARITIMA, FALLA_TECNICA, SEGURIDAD_OPERATIVA o FUERZA_MAYOR");
        var salida = bloquear(id);
        var origen = salida.getEstado();
        // El inicio automatico o una peticion anterior puede haber iniciado la salida.
        // Comprobar bajo bloqueo evita repetir la transicion y modificar inicioReal.
        if (origen == EstadoSalida.EN_CURSO && destino == EstadoSalida.EN_CURSO) return salida;
        // Si el cierre automatico se adelanto al manual, conservar el cierre ya registrado.
        if (origen == EstadoSalida.COMPLETADA && destino == EstadoSalida.COMPLETADA) return salida;
        boolean valida = origen == EstadoSalida.PROGRAMADA
                && (destino == EstadoSalida.EN_CURSO || destino == EstadoSalida.CANCELADA)
                || origen == EstadoSalida.EN_CURSO && destino == EstadoSalida.COMPLETADA;
        if (!valida) throw error(HttpStatus.CONFLICT, "Transición de estado no permitida: " + origen + " -> " + destino);
        if (destino == EstadoSalida.CANCELADA && pasajerosReservados(id) > 0 && motivoCancelacion == null)
            throw error(HttpStatus.BAD_REQUEST, "El motivo de cancelación es obligatorio cuando la salida tiene reservas activas");
        var ahora = LocalDateTime.now(ZONA);
        if (destino == EstadoSalida.EN_CURSO) {
            if (!salida.isEsDemo() && pasajerosReservados(id) <= 0)
                throw error(HttpStatus.CONFLICT, "No puedes iniciar una salida sin pasajeros reservados.");
            if (!salida.isEsDemo() && ahora.isBefore(inicio(salida))) throw error(HttpStatus.CONFLICT, "La salida no puede iniciar antes de su hora programada");
            if (!salida.isEsDemo() && !inicioAutomatico && !ahora.isBefore(fin(salida))) throw error(HttpStatus.CONFLICT, "El intervalo programado ya terminó; la salida no puede iniciarse");
            bloquearAsignacion(salida);
            validarRecursos(salida);
            validarSolapamientos(salida, id, salida.isEsDemo());
            // Una salida atrasada no debe iniciar mientras otra usa la embarcación.
            if (!salida.isEsDemo() && salidas.findByEmbarcacionIdOrderByFechaAscHoraSalidaAsc(salida.getEmbarcacion().getId()).stream()
                    .anyMatch(s -> !s.getId().equals(id) && s.getEstado() == EstadoSalida.EN_CURSO)) {
                throw error(HttpStatus.CONFLICT, "La embarcación ya tiene una salida en curso");
            }
        }
        if (destino == EstadoSalida.COMPLETADA && ahora.isBefore(fin(salida))) {
            throw error(HttpStatus.CONFLICT, "La salida no puede completarse antes de su hora prevista de finalización");
        }
        if (destino != EstadoSalida.EN_CURSO) {
            salida.setEmbarcacion(embarcaciones.bloquearPorId(salida.getEmbarcacion().getId())
                    .orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Embarcación no encontrada")));
        }
        validarOcupacion(salida);
        var canceladas = new java.util.ArrayList<Reserva>();
        if (destino == EstadoSalida.CANCELADA) {
            // Toda operación de reservas bloquea primero la salida: no hay doble restitución.
            long reintegrar = 0;
            for (var reserva : reservas.findBySalidaIdOrderByIdAsc(id)) {
                if (reserva.getEstado() != EstadoReserva.CANCELADA) {
                    if (reserva.getPasajeros() <= 0) throw error(HttpStatus.CONFLICT, "Una reserva tiene una cantidad inválida de pasajeros");
                    reintegrar += reserva.getPasajeros();
                    reserva.cancelar();
                    canceladas.add(reserva);
                }
            }
            salida.setCuposDisponibles(Math.toIntExact(salida.getCuposDisponibles() + reintegrar));
            salida.setMotivoCancelacion(motivoCancelacion);
            salida.setFechaCancelacion(LocalDateTime.now(ZONA));
        }
        if (origen == EstadoSalida.PROGRAMADA && destino == EstadoSalida.EN_CURSO)
            salida.setInicioReal(LocalDateTime.now(ZONA));
        if (origen == EstadoSalida.EN_CURSO && destino == EstadoSalida.COMPLETADA)
            salida.setFinReal(LocalDateTime.now(ZONA));
        salida.setEstado(destino);
        var guardada = salidas.saveAndFlush(salida);
        avisarCambioDemo(guardada);
        if (!guardada.isEsDemo()) {
            // Orden único de destinatarios para evitar bloqueos cruzados entre salidas.
            if (destino == EstadoSalida.CANCELADA) {
                canceladas.sort(java.util.Comparator.comparing(reserva -> reserva.getCliente().getId()));
                for (var reserva : canceladas) {
                    Long usuarioId = reserva.getCliente().getId();
                    notificaciones.generar(usuarioId, "RESERVA_CANCELADA:" + reserva.getId(),
                            "RESERVA_CANCELADA", "Reserva cancelada", "Tu reserva #" + reserva.getId()
                                    + " fue cancelada por la cancelación de la salida #" + id
                                    + ". Motivo: " + motivoNotificacion(motivoCancelacion) + ".");
                    notificaciones.generar(usuarioId, "SALIDA_CANCELADA:" + id,
                            "SALIDA_CANCELADA", "Salida cancelada", "Salida #" + id + " — " + guardada.getTour().getNombre()
                                    + " del " + horarioNotificacion(inicio(guardada)) + " cancelada. Motivo: "
                                    + motivoNotificacion(motivoCancelacion) + ".");
                }
            } else if (destino == EstadoSalida.COMPLETADA) {
                reservas.findBySalidaIdOrderByIdAsc(id).stream()
                        .filter(reserva -> reserva.getEstado() == EstadoReserva.CONFIRMADA)
                        .map(reserva -> reserva.getCliente().getId()).distinct().sorted()
                        .forEach(usuarioId -> notificaciones.generar(usuarioId, "SALIDA_COMPLETADA:" + id,
                                "SALIDA_COMPLETADA", "Califica tu experiencia",
                                "Tu salida ha finalizado. Te invitamos a calificar tu experiencia."));
            }
        }
        return guardada;
    }

    private boolean reservaActiva(Reserva reserva) {
        return reserva.getEstado() == EstadoReserva.PENDIENTE || reserva.getEstado() == EstadoReserva.CONFIRMADA;
    }
    private void notificarClientes(List<Reserva> afectadas, String evento, String tipo, String titulo, String mensaje) {
        // Orden único de destinatarios: mantiene el orden de bloqueo del sistema de notificaciones.
        afectadas.stream().map(r -> r.getCliente().getId()).distinct().sorted()
                .forEach(usuarioId -> notificaciones.generar(usuarioId, evento, tipo, titulo, mensaje));
    }
    private String referenciaEmbarcacion(Embarcacion embarcacion) {
        return embarcacion.getNombre() + " (#" + embarcacion.getId() + ")";
    }
    private String horarioNotificacion(LocalDateTime horario) {
        return horario.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm")) + " (Perú)";
    }
    private String motivoNotificacion(String motivo) {
        if (motivo == null) return "No especificado";
        return switch (motivo) {
            case "CONDICIONES_MARITIMAS" -> "Condiciones marítimas";
            case "AUTORIDAD_MARITIMA" -> "Autoridad marítima";
            case "FALLA_TECNICA" -> "Falla técnica";
            case "SEGURIDAD_OPERATIVA" -> "Seguridad operativa";
            case "FUERZA_MAYOR" -> "Fuerza mayor";
            default -> "No especificado";
        };
    }

    private void validarCambioOperativo(SalidaProgramada salida) {
        if (salida.isCambioOperativoConsumido())
            throw error(HttpStatus.CONFLICT, "La salida ya consumió su único cambio operativo con reservas activas; no se permite reprogramar ni cambiar la embarcación");
    }

    private SalidaProgramada bloquear(Long id) {
        validarId(id);
        return accesible(salidas.bloquearPorId(id).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Salida no encontrada")));
    }

    private SalidaProgramada bloquearSinReservas(Long id) {
        var salida = bloquear(id);
        if (salida.getEstado() != EstadoSalida.PROGRAMADA)
            throw error(HttpStatus.CONFLICT, "Solo se puede eliminar una salida PROGRAMADA; no se permite eliminar salidas EN_CURSO, COMPLETADA, CANCELADA o NO_REALIZADA");
        if (reservas.existsBySalidaId(id)) throw error(HttpStatus.CONFLICT,
                "No se puede eliminar una salida que tiene o tuvo reservas, incluidas las CANCELADAS; utiliza la cancelación para conservar su historial");
        if (!inicio(salida).isAfter(LocalDateTime.now(ZONA)))
            throw error(HttpStatus.CONFLICT, "No se puede eliminar una salida cuya hora programada ya pasó");
        return salida;
    }

    private void cargarAsignacion(SalidaProgramada salida, boolean creacion) {
        bloquearAsignacion(salida);
        validarRecursos(salida);
        if (creacion) salida.setCuposDisponibles(salida.getEmbarcacion().getCapacidad());
        if (salida.getCuposDisponibles() > salida.getEmbarcacion().getCapacidad())
            throw error(HttpStatus.BAD_REQUEST, "Los cupos no pueden superar la capacidad de la embarcación");
        fin(salida); // Detecta también fechas que desbordan al sumar la duración.
    }

    private void bloquearAsignacion(SalidaProgramada salida) {
        // Orden de bloqueo: salida (si existe), tour, embarcación.
        salida.setTour(tours.bloquearPorId(salida.getTour().getId())
                .orElseThrow(() -> error(HttpStatus.NOT_FOUND, "El tour indicado no existe")));
        salida.setEmbarcacion(embarcaciones.bloquearPorId(salida.getEmbarcacion().getId())
                .orElseThrow(() -> error(HttpStatus.NOT_FOUND, "La embarcación indicada no existe")));
    }

    private void validarRecursos(SalidaProgramada salida) {
        if (!Boolean.TRUE.equals(salida.getTour().getActivo()))
            throw error(HttpStatus.CONFLICT, "El tour debe estar activo");
        String motivo = motivoEmbarcacionNoOperativa(salida.getEmbarcacion());
        if (motivo != null) throw error(HttpStatus.CONFLICT, motivo);
        validarTour(salida.getTour());
    }

    private void validarTour(Tour tour) {
        if (!Boolean.TRUE.equals(tour.getActivo()))
            throw error(HttpStatus.CONFLICT, "El tour debe estar activo");
        Integer duracion = tour.getDuracionMinutos();
        if (duracion == null || duracion <= 0)
            throw error(HttpStatus.CONFLICT, "El tour debe tener una duración válida");
    }

    private String motivoEmbarcacionNoOperativa(Embarcacion embarcacion) {
        if (!Boolean.TRUE.equals(embarcacion.getActivo())) return "La embarcación debe estar activa";
        Integer capacidad = embarcacion.getCapacidad();
        return capacidad == null || capacidad < 1 || capacidad > 100
                ? "La embarcación debe tener una capacidad entre 1 y 100" : null;
    }

    private void validarOcupacion(SalidaProgramada salida) {
        Integer cupos = salida.getCuposDisponibles();
        Integer capacidad = salida.getEmbarcacion().getCapacidad();
        long ocupados = reservas.pasajerosActivos(salida.getId(), EstadoReserva.CANCELADA);
        if (cupos == null || cupos < 0 || capacidad == null || capacidad < 1 || capacidad > 100
                || ocupados < 0 || cupos + ocupados > capacidad)
            throw error(HttpStatus.CONFLICT, "Los cupos y reservas son incompatibles con la capacidad de la embarcación");
    }

    private void validarSolapamientos(SalidaProgramada salida, Long excluirId) {
        validarSolapamientos(salida, excluirId, false);
    }

    private void validarSolapamientos(SalidaProgramada salida, Long excluirId, boolean bypassDemo) {
        if (bypassDemo) { modoDemo.exigirActivo(); return; }
        var conflicto = buscarSolapamiento(salida,
                salidas.findByEmbarcacionIdOrderByFechaAscHoraSalidaAsc(salida.getEmbarcacion().getId()), excluirId, true);
        if (conflicto != null) throw error(HttpStatus.CONFLICT, motivoConflictoEmbarcacion(conflicto));
    }

    private SalidaProgramada buscarSolapamiento(SalidaProgramada salida, List<SalidaProgramada> candidatas,
            Long excluirId, boolean embarcacion) {
        var inicio = inicio(salida);
        var fin = embarcacion ? finOperativo(salida) : fin(salida);
        // Se incluyen días adyacentes: un recorrido puede cruzar medianoche.
        for (var otra : candidatas) {
            if ((excluirId != null && excluirId.equals(otra.getId()))
                    || otra.getEstado() == EstadoSalida.CANCELADA || otra.getEstado() == EstadoSalida.NO_REALIZADA) continue;
            if (inicio.isBefore(embarcacion ? finOperativo(otra) : fin(otra)) && inicio(otra).isBefore(fin))
                return otra;
        }
        return null;
    }

    private String motivoConflictoEmbarcacion(SalidaProgramada otra) {
        return "Conflicto con la salida " + otra.getId()
                + ": la embarcación requiere 60 minutos de buffer después de cada tour."
                + " Su intervalo ocupado termina el " + finOperativo(otra) + " (America/Lima)";
    }

    private String motivoConflictoOperador(SalidaProgramada otra) {
        return "El operador tiene un solapamiento con la salida "
                + otra.getId() + "; su tour termina el " + fin(otra) + " (America/Lima)";
    }

    private void asignarOperador(SalidaProgramada salida, Long excluirId) {
        asignarOperador(salida, excluirId, false);
    }

    private void asignarOperador(SalidaProgramada salida, Long excluirId, boolean bypassDemo) {
        if (salida.getOperador() == null || salida.getOperador().getId() == null)
            throw error(HttpStatus.BAD_REQUEST, "El operador responsable es obligatorio");
        validarId(salida.getOperador().getId());
        // Serializa las asignaciones del mismo operador durante la validacion y guardado.
        var operador = usuarios.bloquearPorId(salida.getOperador().getId())
                .orElseThrow(() -> error(HttpStatus.NOT_FOUND, "El operador indicado no existe"));
        if (operador.getRol() == null || !"OPERADOR".equals(operador.getRol().getNombre()))
            throw error(HttpStatus.BAD_REQUEST, "El usuario responsable debe tener rol OPERADOR");
        if (!operador.isActivo())
            throw error(HttpStatus.CONFLICT, "El operador responsable debe estar activo");
        if (!bypassDemo) {
            var conflicto = buscarSolapamiento(salida,
                    salidas.findByOperador_IdOrderByFechaAscHoraSalidaAsc(operador.getId()), excluirId, false);
            if (conflicto != null) throw error(HttpStatus.CONFLICT, motivoConflictoOperador(conflicto));
        }
        salida.setOperador(operador);
    }

    private static LocalDateTime inicio(SalidaProgramada salida) {
        if (salida.getFecha() == null || salida.getHoraSalida() == null)
            throw error(HttpStatus.CONFLICT, "La salida tiene una fecha u hora inválida");
        return LocalDateTime.of(salida.getFecha(), salida.getHoraSalida());
    }

    private static LocalDateTime fin(SalidaProgramada salida) {
        var duracion = salida.getTour().getDuracionMinutos();
        if (duracion == null || duracion <= 0) throw error(HttpStatus.CONFLICT, "El tour tiene una duración inválida");
        try { return inicio(salida).plusMinutes(duracion); }
        catch (DateTimeException | ArithmeticException ex) {
            throw error(HttpStatus.BAD_REQUEST, "La fecha y duración producen una hora final fuera de rango");
        }
    }

    private static LocalDateTime finOperativo(SalidaProgramada salida) {
        try { return fin(salida).plusMinutes(60); }
        catch (DateTimeException | ArithmeticException ex) {
            throw error(HttpStatus.BAD_REQUEST, "La fecha y el buffer operativo producen una hora final fuera de rango");
        }
    }

    private void validarDatos(SalidaProgramada salida, boolean creacion) {
        validarDatos(salida, creacion, false);
    }

    private void validarDatos(SalidaProgramada salida, boolean creacion, boolean bypassDemo) {
        validarHorario(salida, bypassDemo);
        if (!creacion && (salida.getCuposDisponibles() == null || salida.getCuposDisponibles() < 0 || salida.getCuposDisponibles() > 100))
            throw error(HttpStatus.BAD_REQUEST, "Los cupos deben estar entre 0 y 100");
        if (salida.getTour() == null || salida.getEmbarcacion() == null)
            throw error(HttpStatus.BAD_REQUEST, "El tour y la embarcación son obligatorios");
        validarId(salida.getTour().getId());
        validarId(salida.getEmbarcacion().getId());
    }

    private void validarHorario(SalidaProgramada salida, boolean bypassDemo) {
        if (bypassDemo) modoDemo.exigirActivo();
        if (salida == null || salida.getFecha() == null || salida.getHoraSalida() == null)
            throw error(HttpStatus.BAD_REQUEST, "La fecha y hora de salida son obligatorias");
        if (!bypassDemo) HorizonteOperativo.validar(salida.getFecha());
        if (!bypassDemo && (salida.getHoraSalida().isBefore(LocalTime.of(6, 0))
                || salida.getHoraSalida().isAfter(LocalTime.of(19, 0))))
            throw error(HttpStatus.BAD_REQUEST, "La hora de inicio debe estar entre 06:00 y 19:00 (America/Lima)");
        if (!bypassDemo && !inicio(salida).isAfter(LocalDateTime.now(ZONA)))
            throw error(HttpStatus.BAD_REQUEST, "La fecha y hora deben ser futuras en America/Lima");
    }

    private void validarAnticipacionCreacion(SalidaProgramada salida) {
        validarAnticipacionCreacion(salida, salida.isEsDemo());
    }

    private void avisarCambioDemo(SalidaProgramada salida) {
        if (salida.isEsDemo()) eventos.publishEvent(new SalidasDemoModificadas(List.of(salida.getId())));
    }

    private void validarAnticipacionCreacion(SalidaProgramada salida, boolean bypassDemo) {
        // No usar validarDatos(creacion): cambiarEmbarcacion también lo invoca con true.
        if (!bypassDemo && inicio(salida).isBefore(LocalDateTime.now(ZONA).plusHours(24)))
            throw error(HttpStatus.BAD_REQUEST, "Las salidas normales deben crearse con al menos 24 horas de anticipación (America/Lima)");
    }

    private void validarEstadoEstructural(SalidaProgramada salida) {
        if (salida.getEstado() != null && salida.getEstado() != EstadoSalida.PROGRAMADA)
            throw error(HttpStatus.BAD_REQUEST, "La salida se crea como PROGRAMADA; para cambiar su estado utiliza PATCH");
    }

    private static void validarId(Long id) {
        if (id == null || id <= 0) throw error(HttpStatus.BAD_REQUEST, "El ID debe ser un entero positivo");
    }

    private void validarExistenciaTour(Long id) {
        validarId(id);
        if (!tours.existsById(id)) throw error(HttpStatus.NOT_FOUND, "El tour indicado no existe");
    }

    private static ResponseStatusException error(HttpStatus estado, String mensaje) {
        return new ResponseStatusException(estado, mensaje);
    }
}
