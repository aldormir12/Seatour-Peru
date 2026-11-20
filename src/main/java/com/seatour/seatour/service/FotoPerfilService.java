package com.seatour.seatour.service;

import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.model.*;
import com.seatour.seatour.repository.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import java.io.*;
import java.nio.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.imageio.ImageIO;

@Service
@Transactional(readOnly = true)
public class FotoPerfilService {
    private static final int MAXIMO = 5 * 1024 * 1024;
    private static final long PIXELES = 16_000_000L;
    private final UsuarioRepository usuarios;
    private final FotoPerfilRepository fotos;
    public FotoPerfilService(UsuarioRepository usuarios, FotoPerfilRepository fotos) { this.usuarios = usuarios; this.fotos = fotos; }
    public record Imagen(String tipo, byte[] contenido) {}

    public Optional<Imagen> consultar(LoginRespuesta actor) {
        var usuario = cliente(actor, false);
        return fotos.findById(usuario.getId()).map(f -> new Imagen(f.getTipo(), f.getContenido()));
    }
    @Transactional
    public Imagen guardar(LoginRespuesta actor, MultipartFile archivo) {
        // Validar antes de bloquear al usuario; la sustitucion en BD es atomica.
        var imagen = validar(archivo);
        var usuario = cliente(actor, true);
        var foto = fotos.findById(usuario.getId()).orElseGet(() -> new FotoPerfil(usuario));
        foto.cambiar(imagen.tipo(), imagen.contenido());
        fotos.saveAndFlush(foto);
        return imagen;
    }
    @Transactional
    public void eliminar(LoginRespuesta actor) {
        var usuario = cliente(actor, true);
        fotos.findById(usuario.getId()).ifPresent(fotos::delete);
    }
    private Usuario cliente(LoginRespuesta actor, boolean bloquear) {
        if (actor == null || actor.id() == null || !"CLIENTE".equals(actor.rol()))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Solo un cliente puede gestionar su foto");
        var usuario = (bloquear ? usuarios.bloquearPorId(actor.id()) : usuarios.findById(actor.id()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Usuario no encontrado"));
        if (!usuario.isActivo() || !"CLIENTE".equals(usuario.getRol().getNombre()))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Acceso denegado");
        return usuario;
    }
    private Imagen validar(MultipartFile archivo) {
        if (archivo == null || archivo.isEmpty()) throw invalida("Selecciona una imagen no vacía");
        if (archivo.getSize() > MAXIMO) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "La foto no puede superar los 5 MB");
        String nombre = Objects.toString(archivo.getOriginalFilename(), "");
        String extension = nombre.substring(nombre.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        if (!Set.of("jpg", "jpeg", "png", "webp").contains(extension)) throw invalida("Aceptamos JPG, JPEG, PNG y WebP");
        try {
            byte[] datos = archivo.getBytes();
            if (datos.length > MAXIMO) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "La foto no puede superar los 5 MB");
            boolean png = datos.length > 24 && Arrays.equals(Arrays.copyOf(datos, 8), new byte[]{(byte)137,80,78,71,13,10,26,10});
            boolean jpg = datos.length > 4 && datos[0] == (byte)255 && datos[1] == (byte)216 && datos[2] == (byte)255;
            boolean webp = datos.length > 20 && texto(datos, 0, 4).equals("RIFF") && texto(datos, 8, 4).equals("WEBP");
            if (!(extension.equals("png") ? png : extension.equals("webp") ? webp : jpg)) throw invalida("El contenido no corresponde al formato indicado");
            if (webp) validarWebp(datos);
            else try (var entrada = ImageIO.createImageInputStream(new ByteArrayInputStream(datos))) {
                var lectores = ImageIO.getImageReaders(entrada);
                if (!lectores.hasNext()) throw invalida("La imagen está dañada");
                var lector = lectores.next();
                try {
                    lector.setInput(entrada);
                    dimensiones(lector.getWidth(0), lector.getHeight(0));
                    if (lector.read(0) == null) throw invalida("La imagen está dañada");
                } finally { lector.dispose(); }
            }
            return new Imagen(webp ? "image/webp" : png ? "image/png" : "image/jpeg", datos);
        } catch (IOException | IndexOutOfBoundsException error) { throw invalida("La imagen está dañada"); }
    }
    // Validacion estructural RIFF y dimensiones VP8/VP8L/VP8X, sin depender de codecs externos.
    private void validarWebp(byte[] datos) {
        if (u32(datos, 4) != datos.length - 8L) throw invalida("WebP invalido");
        boolean imagen = false;
        for (int posicion = 12; posicion < datos.length;) {
            if (posicion + 8 > datos.length) throw invalida("WebP invalido");
            String tipo = texto(datos, posicion, 4);
            long longitud = u32(datos, posicion + 4);
            int inicio = posicion + 8;
            long fin = inicio + longitud;
            long siguiente = fin + (longitud & 1);
            if (siguiente > datos.length) throw invalida("WebP invalido");
            if (tipo.equals("VP8X")) {
                if (longitud != 10) throw invalida("WebP invalido");
                dimensiones(1 + u24(datos, inicio + 4), 1 + u24(datos, inicio + 7));
            } else if (tipo.equals("VP8 ") || tipo.equals("VP8L")) {
                validarPixelesWebp(datos, inicio, longitud, tipo);
                imagen = true;
            } else if (tipo.equals("ANMF")) {
                if (longitud < 24) throw invalida("WebP invalido");
                dimensiones(1 + u24(datos, inicio + 6), 1 + u24(datos, inicio + 9));
                // Un frame animado debe contener al menos un chunk de imagen valido.
                boolean frame = false;
                for (int p = inicio + 16; p < fin;) {
                    if (p + 8 > fin) throw invalida("WebP invalido");
                    String chunk = texto(datos, p, 4);
                    long tamano = u32(datos, p + 4);
                    long proximo = p + 8L + tamano + (tamano & 1);
                    if (proximo > fin) throw invalida("WebP invalido");
                    if (chunk.equals("VP8 ") || chunk.equals("VP8L")) { validarPixelesWebp(datos, p + 8, tamano, chunk); frame = true; }
                    p = (int) proximo;
                }
                if (!frame) throw invalida("WebP invalido");
                imagen = true;
            }
            posicion = (int) siguiente;
        }
        if (!imagen) throw invalida("WebP invalido");
    }
    private void validarPixelesWebp(byte[] datos, int inicio, long longitud, String tipo) {
        if (tipo.equals("VP8 ")) {
            if (longitud < 10 || (datos[inicio] & 1) != 0 || (datos[inicio + 3] & 255) != 0x9d
                    || (datos[inicio + 4] & 255) != 1 || (datos[inicio + 5] & 255) != 0x2a) throw invalida("WebP invalido");
            dimensiones(((datos[inicio + 7] & 255) << 8 | (datos[inicio + 6] & 255)) & 0x3fff,
                    ((datos[inicio + 9] & 255) << 8 | (datos[inicio + 8] & 255)) & 0x3fff);
        } else {
            if (longitud < 5 || (datos[inicio] & 255) != 0x2f) throw invalida("WebP invalido");
            long bits = u32(datos, inicio + 1);
            if ((bits >>> 29) != 0) throw invalida("WebP invalido");
            dimensiones(1 + (int)(bits & 0x3fff), 1 + (int)((bits >>> 14) & 0x3fff));
        }
    }
    private void dimensiones(int ancho, int alto) {
        if (ancho < 1 || alto < 1 || (long) ancho * alto > PIXELES) throw invalida("La foto no puede superar los 16 megapíxeles");
    }
    private static long u32(byte[] datos, int inicio) { return Integer.toUnsignedLong(ByteBuffer.wrap(datos, inicio, 4).order(ByteOrder.LITTLE_ENDIAN).getInt()); }
    private static int u24(byte[] datos, int inicio) { return (datos[inicio] & 255) | ((datos[inicio + 1] & 255) << 8) | ((datos[inicio + 2] & 255) << 16); }
    private static String texto(byte[] datos, int inicio, int longitud) { return new String(datos, inicio, longitud, StandardCharsets.US_ASCII); }
    private static ResponseStatusException invalida(String mensaje) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, mensaje); }
}
