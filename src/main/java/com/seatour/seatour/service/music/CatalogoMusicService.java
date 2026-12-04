package com.seatour.seatour.service.music;

import com.seatour.seatour.dto.music.*;
import com.seatour.seatour.model.music.Cancion;
import com.seatour.seatour.repository.music.CancionRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.*;
import org.springframework.data.domain.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.io.IOException;
import java.nio.file.*;
import java.util.*;

@Service
@Transactional(readOnly = true)
public class CatalogoMusicService {
    private final CancionRepository canciones;
    private final Path directorio;

    public CatalogoMusicService(CancionRepository canciones,
            @Value("${seatour.music.directorio:./uploads/music}") String directorio) {
        this.canciones = canciones;
        this.directorio = Path.of(directorio).toAbsolutePath().normalize();
    }

    public CancionesPagina buscar(String q, String clasificacion, int pagina, int tamanio) {
        String busqueda = q.strip().toLowerCase(Locale.ROOT).replace("!", "!!").replace("%", "!%").replace("_", "!_");
        String filtro = clasificacion == null || clasificacion.isBlank() ? null : clasificacion.strip().toLowerCase(Locale.ROOT);
        var resultado = canciones.buscar("%" + busqueda + "%", filtro,
                PageRequest.of(pagina, tamanio, Sort.by("titulo").ascending().and(Sort.by("id"))));
        return new CancionesPagina(resultado.stream().map(this::respuesta).toList(), pagina, tamanio, resultado.hasNext());
    }

    public List<String> clasificaciones() { return canciones.clasificaciones(); }
    public CancionRespuesta consultar(Long id) { return respuesta(exigir(id)); }
    public Resource audio(Long id) {
        String hash = exigir(id).getSha256();
        if (!hash.matches("[a-f0-9]{64}")) throw noEncontrada();
        return archivo("audio", hash + ".mp3");
    }
    public Resource portada(Long id) {
        String nombre = exigir(id).getArchivoPortada();
        if (nombre == null || !nombre.matches("[a-f0-9]{64}\\.(jpg|png)")) throw noEncontrada();
        return archivo("covers", nombre);
    }
    private Cancion exigir(Long id) {
        return canciones.findByIdAndActivaTrue(id).orElseThrow(CatalogoMusicService::noEncontrada);
    }
    private CancionRespuesta respuesta(Cancion c) {
        String base = "/api/music/canciones/" + c.getId();
        return new CancionRespuesta(c.getId(), c.getTitulo(), c.getArtista(), c.getAlbum(),
                c.getClasificacion(), c.getDuracionMs(), base + "/audio",
                c.getArchivoPortada() == null ? null : base + "/portada");
    }
    private Resource archivo(String carpeta, String nombre) {
        try {
            Path raiz = directorio.toRealPath();
            Path archivo = raiz.resolve(carpeta).resolve(nombre).toRealPath();
            if (!archivo.startsWith(raiz) || !Files.isRegularFile(archivo) || !Files.isReadable(archivo)) throw noEncontrada();
            return new FileSystemResource(archivo);
        } catch (IOException error) { throw noEncontrada(); }
    }
    private static ResponseStatusException noEncontrada() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Recurso musical no disponible");
    }
}
