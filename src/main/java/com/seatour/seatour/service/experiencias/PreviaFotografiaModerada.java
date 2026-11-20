package com.seatour.seatour.service.experiencias;

import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import javax.imageio.ImageIO;

/** Transforma en memoria; no guarda derivados ni modifica la evidencia original. */
final class PreviaFotografiaModerada {
    private PreviaFotografiaModerada() {}
    static byte[] pixelar(byte[] original) throws IOException {
        BufferedImage imagen;
        int anchoOriginal;
        int altoOriginal;
        try (var entrada = ImageIO.createImageInputStream(new ByteArrayInputStream(original))) {
            if (entrada == null) throw new IOException("Vista protegida no disponible");
            var lectores = ImageIO.getImageReaders(entrada);
            if (!lectores.hasNext()) throw new IOException("Vista protegida no disponible");
            var lector = lectores.next();
            try {
                lector.setInput(entrada);
                anchoOriginal = lector.getWidth(0);
                altoOriginal = lector.getHeight(0);
                if (anchoOriginal <= 0 || altoOriginal <= 0 || (long) anchoOriginal * altoOriginal > 40_000_000L)
                    throw new IOException("Vista protegida no disponible");
                var parametros = lector.getDefaultReadParam();
                int salto = Math.max(1, Math.max(anchoOriginal, altoOriginal) / 96);
                parametros.setSourceSubsampling(salto, salto, 0, 0);
                imagen = lector.read(0, parametros);
            } finally { lector.dispose(); }
        }
        if (imagen == null) throw new IOException("Vista protegida no disponible");
        double factor = 6.0 / Math.max(imagen.getWidth(), imagen.getHeight());
        int ancho = Math.max(1, (int) (imagen.getWidth() * factor));
        int alto = Math.max(1, (int) (imagen.getHeight() * factor));
        var pequena = new BufferedImage(ancho, alto, BufferedImage.TYPE_INT_RGB);
        var reduccion = pequena.createGraphics();
        try {
            reduccion.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            reduccion.drawImage(imagen, 0, 0, ancho, alto, null);
        } finally { reduccion.dispose(); }
        double escala = Math.min(1.0, 720.0 / Math.max(anchoOriginal, altoOriginal));
        var previa = new BufferedImage(Math.max(1, (int) (anchoOriginal * escala)),
                Math.max(1, (int) (altoOriginal * escala)), BufferedImage.TYPE_INT_RGB);
        var ampliacion = previa.createGraphics();
        try {
            ampliacion.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_NEAREST_NEIGHBOR);
            ampliacion.drawImage(pequena, 0, 0, previa.getWidth(), previa.getHeight(), null);
        } finally { ampliacion.dispose(); }
        var salida = new ByteArrayOutputStream();
        if (!ImageIO.write(previa, "png", salida)) throw new IOException("Vista protegida no disponible");
        return salida.toByteArray();
    }
}
