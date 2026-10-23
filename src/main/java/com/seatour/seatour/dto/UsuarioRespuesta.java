package com.seatour.seatour.dto;

import com.seatour.seatour.model.Usuario;

public record UsuarioRespuesta(Long id, String nombre, String apellido, String correo,
                               boolean activo, String rol, java.time.Instant fechaCreacion,
                               java.time.Instant ultimoLoginExitoso, ActividadSalidas actividadSalidas,
                               ActividadModeracion actividadModeracion) {
    public record ActividadSalidas(long asignadas, long completadas) {}
    public record ActividadModeracion(long eventos, java.time.Instant ultimaActividad) {}

    public static UsuarioRespuesta desde(Usuario usuario) {
        return desde(usuario, null, null);
    }

    public static UsuarioRespuesta desde(Usuario usuario, ActividadSalidas salidas, ActividadModeracion moderacion) {
        return new UsuarioRespuesta(usuario.getId(), usuario.getNombre(), usuario.getApellido(),
                usuario.getCorreo(), usuario.isActivo(), usuario.getRol().getNombre(),
                usuario.getFechaCreacion(), usuario.getUltimoLoginExitoso(), salidas, moderacion);
    }
}
