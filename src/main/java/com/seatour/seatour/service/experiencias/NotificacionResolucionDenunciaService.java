package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.model.experiencias.IncidenteExperiencia;
import com.seatour.seatour.repository.UsuarioRepository;
import com.seatour.seatour.repository.experiencias.DenunciaExperienciaRepository;
import com.seatour.seatour.service.NotificacionService;
import java.util.TreeSet;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@Transactional(propagation = Propagation.MANDATORY)
public class NotificacionResolucionDenunciaService {
    private final DenunciaExperienciaRepository denuncias;
    private final UsuarioRepository usuarios;
    private final NotificacionService notificaciones;

    public NotificacionResolucionDenunciaService(DenunciaExperienciaRepository denuncias,
            UsuarioRepository usuarios, NotificacionService notificaciones) {
        this.denuncias = denuncias;
        this.usuarios = usuarios;
        this.notificaciones = notificaciones;
    }

    /** Solo desde un cierre nuevo, bajo el bloqueo raíz y en su misma transacción.
     * No consulta ciclos anteriores ni genera avisos al leer resoluciones históricas.
     */
    public void notificarCierre(IncidenteExperiencia incidente, Long autorNotificado) {
        if (incidente.getEstado() != IncidenteExperiencia.Estado.CERRADO) return;
        boolean confirmada = incidente.getResolucion() == IncidenteExperiencia.Resolucion.INFRACCION_CONFIRMADA;
        if (!confirmada && incidente.getResolucion() != IncidenteExperiencia.Resolucion.SIN_INFRACCION) return;
        var destinatarios = denuncias.denunciantesDelCiclo(incidente.getId(), incidente.getCiclo());
        // Incluye el aviso al autor que se publica después, para bloquear en orden ascendente.
        var bloqueados = new TreeSet<>(destinatarios);
        if (autorNotificado != null) bloqueados.add(autorNotificado);
        bloqueados.forEach(usuarios::bloquearPorId);
        String clave = "DENUNCIA_RESUELTA:" + incidente.getId() + ":" + incidente.getCiclo();
        String mensaje = confirmada
                ? "Revisamos el contenido que reportaste y fue retirado de la vista pública por incumplir nuestras normas. Gracias por avisarnos."
                : "Revisamos el contenido que reportaste y no encontramos infracciones de nuestras normas. No se tomaron medidas por esta denuncia.";
        for (Long usuarioId : destinatarios) {
            notificaciones.generar(usuarioId, clave, "DENUNCIA_RESUELTA", "Tu denuncia ha sido revisada", mensaje);
        }
    }
}
