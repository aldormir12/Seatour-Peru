package com.seatour.seatour.service.music;

import com.seatour.seatour.dto.music.MusicaPublicacionCambio;
import com.seatour.seatour.model.experiencias.PublicacionExperiencia;
import com.seatour.seatour.repository.music.CancionRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class MusicaPublicacionService {
    private final CancionRepository canciones;
    public MusicaPublicacionService(CancionRepository canciones) { this.canciones = canciones; }
    public void aplicar(PublicacionExperiencia publicacion, MusicaPublicacionCambio cambio) {
        if (cambio == null) return;
        if (!cambio.isCompleta()) throw invalida();
        if (cambio.cancionId() == null) {
            publicacion.cambiarMusica(null, null);
            return;
        }
        var cancion = canciones.findByIdAndActivaTrue(cambio.cancionId()).orElseThrow(MusicaPublicacionService::invalida);
        int inicio = cambio.inicioSegundo();
        if (inicio < 0 || inicio > 86400 || (inicio + 30L) * 1000 > cancion.getDuracionMs()) throw invalida();
        publicacion.cambiarMusica(cancion, inicio);
    }
    private static ResponseStatusException invalida() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selecciona una cancion disponible y un fragmento completo de 30 segundos");
    }
}
