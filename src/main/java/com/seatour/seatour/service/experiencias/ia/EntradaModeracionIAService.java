package com.seatour.seatour.service.experiencias.ia;

import com.seatour.seatour.service.experiencias.AlmacenFotografiaExperiencia;
import org.springframework.stereotype.Service;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.HexFormat;

@Service
public class EntradaModeracionIAService {
    public static class EntradaNoDisponible extends RuntimeException {
        public EntradaNoDisponible(Throwable causa) { super("No se pudo leer la fotografía local", causa); }
    }
    private static final int MAX_BYTES = 10 * 1024 * 1024;
    private final AlmacenFotografiaExperiencia almacen;
    public EntradaModeracionIAService(AlmacenFotografiaExperiencia almacen) { this.almacen = almacen; }
    public byte[] imagen(String archivo) {
        // Solo nombres generados por el almacén; nunca URL, rutas arbitrarias ni contenido remoto.
        if (archivo == null || !archivo.matches("[a-f0-9-]{36}\\.(jpg|png|webp)"))
            throw new IllegalArgumentException("Referencia de fotografía no válida");
        try (var entrada = almacen.leer(archivo).getInputStream()) {
            byte[] bytes = entrada.readNBytes(MAX_BYTES + 1);
            if (bytes.length == 0 || bytes.length > MAX_BYTES) throw new IllegalArgumentException("Imagen no evaluable");
            return bytes;
        } catch (java.io.IOException | RuntimeException error) { throw new EntradaNoDisponible(error); }
    }
    public String huellaTexto(String texto) { return huella(texto.getBytes(StandardCharsets.UTF_8)); }
    public String huellaImagen(String archivo) { return huella(imagen(archivo)); }
    public String huella(byte[] bytes) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
        catch (NoSuchAlgorithmException error) { throw new IllegalStateException(error); }
    }
    public String tipoMime(String archivo) {
        return archivo.endsWith(".png") ? "image/png" : archivo.endsWith(".webp") ? "image/webp" : "image/jpeg";
    }
}
