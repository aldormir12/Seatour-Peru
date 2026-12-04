package com.seatour.seatour.service;

import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.plugins.jpeg.JPEGImageWriteParam;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.*;
import java.util.Locale;
import java.util.concurrent.Semaphore;

/** Derivado de presentación. Nunca reemplaza el original ni se usa como evidencia. */
public final class OptimizadorImagenWeb {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(OptimizadorImagenWeb.class);
    private static final int LADO_MAXIMO = 1600;
    private static final long MAX_PIXELES = 40_000_000L;
    private static final String CARPETA = ".web-v1";
    private static final String[] FORMATOS = {"jpg", "png", "webp"};
    // Limita el trabajo y la memoria de conversiones concurrentes, también para imágenes antiguas.
    private static final Semaphore conversiones = new Semaphore(2);
    private static final Object[] cerrojos = new Object[32];
    static { java.util.Arrays.setAll(cerrojos, i -> new Object()); }

    private OptimizadorImagenWeb() {}

    public static Resource paraVisualizacion(Resource original) {
        boolean permiso = false;
        try {
            Path fuente = original.getFile().toPath();
            Path existente = buscar(fuente);
            if (existente != null) return new FileSystemResource(existente);
            // Ante una ráfaga se sirve el original; la siguiente consulta puede generar el derivado.
            if (!conversiones.tryAcquire()) return original;
            permiso = true;
            synchronized (cerrojos[Math.floorMod(fuente.hashCode(), cerrojos.length)]) {
                existente = buscar(fuente);
                return new FileSystemResource(existente != null ? existente : generar(fuente));
            }
        } catch (IOException | RuntimeException error) {
            log.warn("No se pudo preparar una imagen web; se conserva la entrega del original ({})",
                    error.getClass().getSimpleName());
            return original;
        } finally {
            if (permiso) conversiones.release();
        }
    }

    private static Path buscar(Path original) throws IOException {
        for (String formato : FORMATOS) {
            Path archivo = destino(original, formato);
            if (Files.isRegularFile(archivo) && Files.size(archivo) > 0
                    && Files.getLastModifiedTime(archivo).compareTo(Files.getLastModifiedTime(original)) >= 0)
                return archivo;
        }
        return null;
    }

    private static Path destino(Path original, String formato) {
        return original.getParent().resolve(CARPETA).resolve(original.getFileName() + "." + formato);
    }

    private static Path generar(Path original) throws IOException {
        if (Files.size(original) > 10 * 1024 * 1024L) throw new IOException("Imagen demasiado grande");
        byte[] bytes = Files.readAllBytes(original);
        String extension = original.getFileName().toString().replaceFirst("^.*\\.", "").toLowerCase(Locale.ROOT);
        // No convertir animaciones en una fotografía fija.
        if (animada(bytes)) return guardar(original, bytes, extension);
        BufferedImage imagen;
        int anchoOriginal, altoOriginal;
        try (var entrada = ImageIO.createImageInputStream(new java.io.ByteArrayInputStream(bytes))) {
            if (entrada == null) throw new IOException("Imagen no decodificable");
            var lectores = ImageIO.getImageReaders(entrada);
            if (!lectores.hasNext()) throw new IOException("Formato sin lector");
            var lector = lectores.next();
            try {
                lector.setInput(entrada);
                int ancho = lector.getWidth(0), alto = lector.getHeight(0);
                anchoOriginal = ancho;
                altoOriginal = alto;
                if (ancho < 1 || alto < 1 || (long) ancho * alto > MAX_PIXELES)
                    throw new IOException("Dimensiones no optimizables");
                var parametros = lector.getDefaultReadParam();
                int salto = Math.max(1, Math.max(ancho, alto) / LADO_MAXIMO);
                parametros.setSourceSubsampling(salto, salto, 0, 0);
                imagen = lector.read(0, parametros);
            } finally { lector.dispose(); }
        }
        if (imagen == null) throw new IOException("Imagen no decodificable");
        int orientacion = orientacion(bytes);
        imagen = orientar(imagen, orientacion);
        double escala = Math.min(1.0, (double) LADO_MAXIMO / Math.max(anchoOriginal, altoOriginal));
        int ancho = Math.max(1, (int) Math.round((orientacion >= 5 ? altoOriginal : anchoOriginal) * escala));
        int alto = Math.max(1, (int) Math.round((orientacion >= 5 ? anchoOriginal : altoOriginal) * escala));
        boolean alpha = imagen.getColorModel().hasAlpha();
        var web = new BufferedImage(ancho, alto, alpha ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB);
        var grafico = web.createGraphics();
        try {
            grafico.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            grafico.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            grafico.drawImage(imagen, 0, 0, ancho, alto, null);
        } finally { grafico.dispose(); }
        String formato = alpha ? "png" : "jpg";
        var escritores = ImageIO.getImageWritersByFormatName(formato);
        if (!escritores.hasNext()) throw new IOException("Formato sin escritor");
        var escritor = escritores.next();
        var buffer = new java.io.ByteArrayOutputStream();
        try (var salida = ImageIO.createImageOutputStream(buffer)) {
            escritor.setOutput(salida);
            var parametros = escritor.getDefaultWriteParam();
            if (!alpha) {
                parametros.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
                parametros.setCompressionQuality(0.88f);
                parametros.setProgressiveMode(ImageWriteParam.MODE_DEFAULT);
                if (parametros instanceof JPEGImageWriteParam jpeg) jpeg.setOptimizeHuffmanTables(true);
            }
            escritor.write(null, new IIOImage(web, null, null), parametros);
        } finally { escritor.dispose(); }
        byte[] optimizada = buffer.toByteArray();
        // Nunca aumentar la transferencia por recodificar un original que ya era pequeño.
        return optimizada.length < bytes.length
                ? guardar(original, optimizada, formato) : guardar(original, bytes, extension);
    }

    private static Path guardar(Path original, byte[] bytes, String formato) throws IOException {
        if (!java.util.Set.of(FORMATOS).contains(formato)) throw new IOException("Formato no admitido");
        Path destino = destino(original, formato);
        Files.createDirectories(destino.getParent());
        Path temporal = Files.createTempFile(destino.getParent(), "imagen-", ".tmp");
        try {
            Files.write(temporal, bytes);
            try {
                Files.move(temporal, destino, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException error) {
                Files.move(temporal, destino, StandardCopyOption.REPLACE_EXISTING);
            }
            for (String otro : FORMATOS) {
                Path anterior = destino(original, otro);
                if (!anterior.equals(destino)) Files.deleteIfExists(anterior);
            }
            return destino;
        } finally { Files.deleteIfExists(temporal); }
    }

    /** Se llama únicamente cuando el flujo existente autoriza eliminar el original. */
    public static void eliminar(Path original) throws IOException {
        for (String formato : FORMATOS) Files.deleteIfExists(destino(original, formato));
    }

    private static boolean animada(byte[] bytes) {
        if (bytes.length > 20 && bytes[0] == 'R' && bytes[8] == 'W')
            return bytes[12] == 'V' && bytes[15] == 'X' && (bytes[20] & 2) != 0;
        if (bytes.length > 24 && bytes[0] == (byte) 137) {
            ByteBuffer b = ByteBuffer.wrap(bytes);
            for (int posicion = 8; posicion <= bytes.length - 12;) {
                int longitud = b.getInt(posicion);
                if (longitud < 0 || longitud > bytes.length - posicion - 12) break;
                if (b.getInt(posicion + 4) == 0x6163544c) return true; // acTL
                posicion += longitud + 12;
            }
        }
        return false;
    }

    /** Lee únicamente la orientación EXIF, con límites por segmento/chunk. */
    private static int orientacion(byte[] bytes) {
        if (bytes.length < 12) return 1;
        ByteBuffer b = ByteBuffer.wrap(bytes);
        if (bytes[0] == (byte) 255 && bytes[1] == (byte) 216) {
            for (int p = 2; p <= bytes.length - 4;) {
                if ((bytes[p] & 255) != 255) break;
                int marca = bytes[p + 1] & 255;
                if (marca == 0xda || marca == 0xd9) break;
                if (marca == 0xff) { p++; continue; }
                int longitud = Short.toUnsignedInt(b.getShort(p + 2));
                if (longitud < 2 || longitud > bytes.length - p - 2) break;
                if (marca == 0xe1 && longitud >= 8 && b.getInt(p + 4) == 0x45786966
                        && b.getShort(p + 8) == 0) return tiff(bytes, p + 10, longitud - 8);
                p += 2 + longitud;
            }
        } else if (bytes[0] == (byte) 137) {
            for (int p = 8; p <= bytes.length - 12;) {
                int longitud = b.getInt(p);
                if (longitud < 0 || longitud > bytes.length - p - 12) break;
                if (b.getInt(p + 4) == 0x65584966) return tiff(bytes, p + 8, longitud); // eXIf
                p += longitud + 12;
            }
        } else if (b.getInt(0) == 0x52494646 && b.getInt(8) == 0x57454250) {
            for (int p = 12; p <= bytes.length - 8;) {
                int longitud = Integer.reverseBytes(b.getInt(p + 4));
                if (longitud < 0 || longitud > bytes.length - p - 8) break;
                if (b.getInt(p) == 0x45584946) {
                    int salto = longitud >= 6 && b.getInt(p + 8) == 0x45786966 ? 6 : 0;
                    return tiff(bytes, p + 8 + salto, longitud - salto);
                }
                long siguiente = (long) p + 8 + longitud + (longitud & 1);
                if (siguiente > bytes.length) break;
                p = (int) siguiente;
            }
        }
        return 1;
    }

    private static int tiff(byte[] bytes, int inicio, int longitud) {
        if (longitud < 8) return 1;
        ByteBuffer b = ByteBuffer.wrap(bytes, inicio, longitud).slice();
        short orden = b.getShort(0);
        if (orden != 0x4949 && orden != 0x4d4d) return 1;
        b.order(orden == 0x4949 ? ByteOrder.LITTLE_ENDIAN : ByteOrder.BIG_ENDIAN);
        if (b.getShort(2) != 42) return 1;
        long tabla = Integer.toUnsignedLong(b.getInt(4));
        if (tabla < 8 || tabla > longitud - 2L) return 1;
        int entradas = Short.toUnsignedInt(b.getShort((int) tabla));
        for (int i = 0; i < entradas; i++) {
            long p = tabla + 2 + i * 12L;
            if (p > longitud - 12L) break;
            int posicion = (int) p;
            if (Short.toUnsignedInt(b.getShort(posicion)) == 0x112
                    && b.getShort(posicion + 2) == 3 && b.getInt(posicion + 4) == 1) {
                int valor = Short.toUnsignedInt(b.getShort(posicion + 8));
                return valor >= 1 && valor <= 8 ? valor : 1;
            }
        }
        return 1;
    }

    private static BufferedImage orientar(BufferedImage imagen, int orientacion) {
        if (orientacion <= 1 || orientacion > 8) return imagen;
        int w = imagen.getWidth(), h = imagen.getHeight();
        AffineTransform matriz = switch (orientacion) {
            case 2 -> new AffineTransform(-1, 0, 0, 1, w, 0);
            case 3 -> new AffineTransform(-1, 0, 0, -1, w, h);
            case 4 -> new AffineTransform(1, 0, 0, -1, 0, h);
            case 5 -> new AffineTransform(0, 1, 1, 0, 0, 0);
            case 6 -> new AffineTransform(0, 1, -1, 0, h, 0);
            case 7 -> new AffineTransform(0, -1, -1, 0, h, w);
            default -> new AffineTransform(0, -1, 1, 0, 0, w);
        };
        var resultado = new BufferedImage(orientacion >= 5 ? h : w, orientacion >= 5 ? w : h,
                imagen.getColorModel().hasAlpha() ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB);
        var grafico = resultado.createGraphics();
        try { grafico.drawImage(imagen, matriz, null); }
        finally { grafico.dispose(); }
        return resultado;
    }
}
