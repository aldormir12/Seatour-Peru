package com.seatour.seatour.service;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.dto.EvaluacionMeteorologicaRespuesta;
import com.seatour.seatour.model.SalidaProgramada;
import com.seatour.seatour.repository.*;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.*;
import org.springframework.web.server.ResponseStatusException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.List;
import java.util.TreeSet;

/** Acciones y eventos locales de demo; no hay cron, sondeo ni supervisión del clima real. */
@Service
public class SimulacionMeteorologicaService {
    private final EscenarioMeteorologicoDemo escenario;
    private final ModoDemoService demo;
    private final SalidaProgramadaRepository salidas;
    private final UsuarioRepository usuarios;
    private final NotificacionService notificaciones;
    private final EvaluacionMeteorologicaService evaluaciones;
    private final EntityManager entidades;
    private final TransactionTemplate escritura;

    public record Estado(boolean activa, String escenarioId, LocalDate fechaInicio, LocalDate fechaFin,
            String zonaHoraria, long salidasComprendidas) {}

    public SimulacionMeteorologicaService(EscenarioMeteorologicoDemo escenario, ModoDemoService demo,
            SalidaProgramadaRepository salidas, UsuarioRepository usuarios,
            NotificacionService notificaciones, EvaluacionMeteorologicaService evaluaciones,
            EntityManager entidades, PlatformTransactionManager transacciones) {
        this.escenario = escenario; this.demo = demo; this.salidas = salidas; this.usuarios = usuarios;
        this.notificaciones = notificaciones; this.evaluaciones = evaluaciones;
        this.entidades = entidades;
        this.escritura = new TransactionTemplate(transacciones);
        this.escritura.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    public Estado estado() {
        var acceso = demo.bloqueoAcciones();
        acceso.lock(); escenario.bloqueo.lock();
        try { return describir(); }
        finally { escenario.bloqueo.unlock(); acceso.unlock(); }
    }

    public Estado cambiar(boolean activa, LoginRespuesta actor) {
        if (actor == null || !"ADMIN".equals(actor.rol()))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Solo ADMIN puede cambiar la simulación");
        var acceso = demo.bloqueoAcciones();
        acceso.lock(); escenario.bloqueo.lock();
        var anterior = escenario.contexto();
        try {
            if (activa) demo.exigirActivo();
            if (activa && anterior != null && anterior.contiene(LocalDate.now(EscenarioMeteorologicoDemo.ZONA))) return describir();
            var siguiente = activa ? escenario.nuevo(actor.id()) : null;
            long[] comprendidas = { 0 };
            if (activa) escenario.preparar(siguiente);
            escritura.executeWithoutResult(tx -> {
                var demos = activa ? bloquearDemos(salidas.listarDemo().stream().map(SalidaProgramada::getId).toList()) : List.<SalidaProgramada>of();
                retirarTodos(actor.id());
                var admin = usuarios.bloquearPorId(actor.id()).orElseThrow(() ->
                        new ResponseStatusException(HttpStatus.FORBIDDEN, "Administrador no disponible"));
                if (!admin.isActivo() || !"ADMIN".equals(admin.getRol().getNombre()))
                    throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Administrador no disponible");
                if (activa) for (var salida : demos) publicar(salida);
                comprendidas[0] = demos.stream().filter(escenario::aplica).count();
            });
            escenario.establecer(siguiente);
            return descripcion(siguiente, comprendidas[0]);
        } catch (RuntimeException ex) {
            escenario.establecer(anterior);
            throw ex;
        } finally { escenario.descartar(); escenario.bloqueo.unlock(); acceso.unlock(); }
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void salidasGuardadas(SalidasDemoModificadas evento) {
        var acceso = demo.bloqueoAcciones();
        acceso.lock(); escenario.bloqueo.lock();
        try {
            if (!demo.activo() || escenario.contexto() == null) return;
            escritura.executeWithoutResult(tx -> {
                // Serializa con activación y retirada; no publica sobre entidades ya eliminadas.
                var demos = bloquearDemos(evento.ids());
                for (var salida : demos) publicar(salida);
                for (Long id : evento.ids()) if (demos.stream().noneMatch(s -> s.getId().equals(id))) retirarDeSalida(id, null);
            });
        } catch (RuntimeException ex) {
            // La salida ya confirmó. Un fallo de avisos nunca convierte un guardado correcto en un error engañoso.
            LoggerFactory.getLogger(getClass()).warn("No se pudieron completar los avisos meteorológicos demo", ex);
        } finally { escenario.bloqueo.unlock(); acceso.unlock(); }
    }

    /** Dentro de la transacción y del bloqueo exclusivo de la limpieza demo existente. */
    public void limpiarConModoDemo() {
        if (!TransactionSynchronizationManager.isActualTransactionActive())
            throw new IllegalStateException("La limpieza demo requiere una transacción");
        retirarTodos(null);
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCommit() { escenario.establecer(null); }
        });
    }

    private Estado describir() {
        var actual = escenario.contexto();
        long cantidad = actual == null || !demo.activo() ? 0
                : salidas.listarDemo().stream().filter(escenario::aplica).count();
        return descripcion(actual, cantidad);
    }

    private Estado descripcion(EscenarioMeteorologicoDemo.Contexto actual, long cantidad) {
        return new Estado(actual != null && demo.activo() && actual.contiene(LocalDate.now(EscenarioMeteorologicoDemo.ZONA)),
                actual == null ? null : actual.id(),
                actual == null ? null : actual.desde(), actual == null ? null : actual.hastaExclusiva().minusDays(1),
                EscenarioMeteorologicoDemo.ZONA.getId(), cantidad);
    }

    private void publicar(SalidaProgramada salida) {
        var actual = escenario.contexto();
        if (actual == null || !demo.activo() || !salida.isEsDemo()) return;
        var admin = usuarios.bloquearPorId(actual.administradorId()).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.CONFLICT, "Administrador no disponible"));
        if (!admin.isActivo() || !"ADMIN".equals(admin.getRol().getNombre())) return;
        if (!escenario.aplica(salida)) { retirarDeSalida(salida.getId(), null); return; }
        var evaluacion = evaluaciones.consultar(salida.getId(),
                new LoginRespuesta(admin.getId(), admin.getNombre(), admin.getCorreo(), "ADMIN"));
        if (!evaluacion.datos().fuentes().contains(EscenarioMeteorologicoDemo.FUENTE)
                || evaluacion.clasificacion() != EvaluacionMeteorologicaRespuesta.Clasificacion.MENOS_FAVORABLE
                || !"COMPLETO".equals(evaluacion.datos().estado())) return;
        String contexto = actual.id() + "|" + salida.getId() + "|" + evaluacion.tourId() + "|"
                + evaluacion.fecha() + "|" + evaluacion.horaSalida() + "|" + evaluacion.duracionMinutos()
                + "|" + evaluacion.zonaMaritima() + "|" + evaluacion.perfil() + "|"
                + evaluacion.mediciones().stream().filter(m -> "FUERA_REFERENCIA_FAVORABLE".equals(m.resultado()))
                        .map(EvaluacionMeteorologicaRespuesta.Medicion::variable).sorted().toList();
        String clave = EscenarioMeteorologicoDemo.TIPO + ":" + salida.getId() + ":" + huella(contexto);
        retirarDeSalida(salida.getId(), clave);
        String mensaje = salida.getTour().getNombre().replace('\n', ' ').replace('\r', ' ') + "\n"
                + salida.getFecha().format(DateTimeFormatter.ofPattern("dd/MM/uuuu")) + " · "
                + salida.getHoraSalida().format(DateTimeFormatter.ofPattern("HH:mm")) + " (Lima)\n"
                + "Se ha simulado un cambio a condiciones adversas para esta salida";
        notificaciones.generar(admin.getId(), clave, EscenarioMeteorologicoDemo.TIPO,
                "Condiciones marítimas desfavorables", mensaje);
    }

    private void retirarDeSalida(Long salidaId, String conservar) {
        entidades.createQuery("delete from Notificacion n where n.tipo = :tipo "
                + "and n.claveDeduplicacion like :prefijo and n.claveDeduplicacion <> :conservar")
                .setParameter("tipo", EscenarioMeteorologicoDemo.TIPO)
                .setParameter("prefijo", EscenarioMeteorologicoDemo.TIPO + ":" + salidaId + ":%")
                .setParameter("conservar", conservar == null ? "" : conservar).executeUpdate();
    }

    private List<SalidaProgramada> bloquearDemos(List<Long> ids) {
        return ids.stream().distinct().sorted().map(salidas::bloquearPorId).flatMap(java.util.Optional::stream)
                .peek(s -> entidades.refresh(s, LockModeType.PESSIMISTIC_WRITE)).filter(SalidaProgramada::isEsDemo).toList();
    }

    private void retirarTodos(Long adicional) {
        var ids = new TreeSet<>(entidades.createQuery("select distinct n.usuario.id from Notificacion n where n.tipo = :tipo order by n.usuario.id", Long.class)
                .setParameter("tipo", EscenarioMeteorologicoDemo.TIPO).getResultList());
        if (adicional != null) ids.add(adicional);
        ids.forEach(id -> usuarios.bloquearPorId(id).orElseThrow());
        entidades.createQuery("delete from Notificacion n where n.tipo = :tipo and n.claveDeduplicacion like :prefijo")
                .setParameter("tipo", EscenarioMeteorologicoDemo.TIPO)
                .setParameter("prefijo", EscenarioMeteorologicoDemo.TIPO + ":%").executeUpdate();
    }

    private String huella(String texto) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(texto.getBytes(StandardCharsets.UTF_8))); }
        catch (NoSuchAlgorithmException ex) { throw new IllegalStateException("SHA-256 no disponible", ex); }
    }
}
