package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.model.experiencias.*;
import com.seatour.seatour.repository.experiencias.FotografiaExperienciaRepository;
import org.springframework.stereotype.Service;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.HexFormat;

/** La visibilidad y @Version no son contenido: ocultar/restaurar no debe crear otro ciclo. */
@Service
public class HuellaContenidoExperienciaService {
    private final FotografiaExperienciaRepository fotos;
    public HuellaContenidoExperienciaService(FotografiaExperienciaRepository fotos) { this.fotos = fotos; }
    public String calcular(PublicacionExperiencia publicacion, ComentarioExperiencia comentario) {
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            agregar(digest, comentario == null ? publicacion.getDescripcion() : comentario.getTexto());
            if (comentario == null) fotos.findByPublicacion_IdOrderByPosicionAsc(publicacion.getId()).forEach(f -> {
                agregar(digest, f.getArchivo()); agregar(digest, String.valueOf(f.getPosicion()));
            });
            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException error) { throw new IllegalStateException(error); }
    }
    private static void agregar(MessageDigest digest, String valor) {
        byte[] bytes = valor.getBytes(StandardCharsets.UTF_8);
        digest.update(java.nio.ByteBuffer.allocate(4).putInt(bytes.length).array());
        digest.update(bytes);
    }
}
