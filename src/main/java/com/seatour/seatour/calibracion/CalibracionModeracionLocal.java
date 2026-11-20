package com.seatour.seatour.calibracion;

import com.seatour.seatour.model.experiencias.EvaluacionModeracionIA.Decision;
import com.seatour.seatour.model.experiencias.EvaluacionModeracionIA.Tipo;
import com.seatour.seatour.service.experiencias.ia.*;
import javax.imageio.ImageIO;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;

/** Ejecutar como Java Main, NUNCA mediante SpringApplication: no abre BD, servidor ni scheduler. */
public final class CalibracionModeracionLocal {
    private static final int MAX_BYTES = 10 * 1024 * 1024;
    private static final int MAX_SOLICITUDES = 10;
    private enum Conjunto {
        HISTORICOS("historicos", "casos.properties", "seatour-10-casos-v1", "C", 8),
        CONTRASTES_TEXTO("contrastes-texto", "casos-contrastes-texto.properties", "seatour-contrastes-texto-v1", "N", 10);
        final String id, archivo, version, prefijo;
        final int textos;
        Conjunto(String id, String archivo, String version, String prefijo, int textos) {
            this.id = id; this.archivo = archivo; this.version = version; this.prefijo = prefijo; this.textos = textos;
        }
    }
    private record Opciones(boolean enviar, Conjunto conjunto) {}
    private record Caso(String id, String grupo, ProveedorModeracionIA.Entrada modalidad,
            Decision esperado, String nota, String texto, String archivo, String hashOriginal) {}
    /** Código y detalle propios: nunca mensajes crudos de archivos, transporte o credenciales. */
    private static final class EntradaInvalida extends IOException {
        final String codigo;
        EntradaInvalida(String codigo, String detalle) { super(detalle); this.codigo = codigo; }
    }
    private static final class Fila {
        final Caso caso;
        String estado = "SIN_EJECUTAR", error, detalleError, hashEnviado, hashOriginalLeido;
        long esperaSugeridaSegundos;
        Instant iniciada, terminada;
        ProveedorModeracionIA.Solicitud solicitud;
        ProveedorModeracionIA.Resultado resultado;
        Decision v2;
        PoliticaCandidataV3.Propuesta v3;
        Fila(Caso caso) { this.caso = caso; }
    }

    public static void main(String[] args) {
        try { System.exit(ejecutar(args)); }
        catch (EntradaInvalida error) {
            System.err.println("CALIBRACION_NO_INICIADA: " + error.codigo + " - " + error.getMessage());
            System.exit(2);
        }
        catch (Exception error) {
            // No imprimir mensajes/causas del transporte, variables del entorno ni contenidos.
            System.err.println("CALIBRACION_NO_INICIADA: revisar argumentos, manifiesto y permisos locales.");
            System.exit(1);
        }
    }

    private static int ejecutar(String[] args) throws IOException {
        var opciones = opciones(args);
        boolean enviar = opciones.enviar();
        var conjunto = opciones.conjunto();
        Path raiz = Path.of("tools/calibracion-ia").toRealPath();
        byte[] manifiesto = Files.readAllBytes(raiz.resolve(conjunto.archivo));
        var propiedades = new Properties();
        try (var reader = new StringReader(new String(manifiesto, StandardCharsets.UTF_8))) { propiedades.load(reader); }
        var filas = cargar(propiedades, conjunto);
        ImageIO.setUseCache(false);
        boolean entradasValidas = true;
        for (var fila : filas) {
            if ("ENTRADA_NO_VALIDADA".equals(fila.estado)) { entradasValidas = false; continue; }
            try { preparar(fila, raiz); }
            catch (EntradaInvalida error) { invalidar(fila, error.codigo, error.getMessage()); entradasValidas = false; }
            catch (NoSuchFileException error) { invalidar(fila, "ARCHIVO_NO_ENCONTRADO", "No existe el archivo local declarado."); entradasValidas = false; }
            catch (AccessDeniedException error) { invalidar(fila, "ARCHIVO_NO_ACCESIBLE", "No hay permiso para leer el archivo local."); entradasValidas = false; }
            catch (IOException error) { invalidar(fila, "LECTURA_LOCAL_FALLIDA", "No se pudo leer la entrada local."); entradasValidas = false; }
            catch (RuntimeException error) { invalidar(fila, "PREPARACION_LOCAL_FALLIDA", "No se pudo preparar la entrada; revisar su formato."); entradasValidas = false; }
        }

        var config = new ConfiguracionModeracionIA(); // Instancia privada: no modifica configuración del backend.
        config.setEvaluacionHabilitada(enviar);
        config.setAccionesAutomaticasHabilitadas(false);
        config.setPoliticaCalibrada(false);
        var v2 = new PoliticaModeracionIA(config);
        var v3 = new PoliticaCandidataV3();
        Path directorioInformes = Path.of("target/calibracion-ia");
        if (conjunto != Conjunto.HISTORICOS) directorioInformes = directorioInformes.resolve(conjunto.id);
        Path salida = directorioInformes.resolve(DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss")
                .withZone(ZoneOffset.UTC).format(Instant.now()) + "-" + UUID.randomUUID().toString().substring(0, 8));
        Files.createDirectories(salida);
        String hashManifiesto = hash(manifiesto);
        escribir(salida, filas, enviar, v2.identificador(), hashManifiesto, conjunto);
        System.out.println("Informe local: " + salida.resolve("informe.md"));
        System.out.println("Conjunto: " + conjunto.id + "; entradas válidas: " + filas.stream().filter(f -> f.solicitud != null).count() + "/" + filas.size());
        if (!enviar) return entradasValidas ? 0 : 2; // Ni siquiera construye el cliente HTTP en --plan.
        if (filas.stream().noneMatch(f -> f.solicitud != null)) return 2;

        var proveedor = new ProveedorModeracionOpenAI(config);
        if (!proveedor.disponible()) {
            for (var fila : filas) if (fila.solicitud != null) {
                fila.estado = "SIN_EJECUTAR"; fila.error = "CREDENCIAL_NO_CONFIGURADA";
            }
            escribir(salida, filas, true, v2.identificador(), hashManifiesto, conjunto);
            return 2;
        }
        int intentos = 0;
        for (var fila : filas) {
            if (fila.solicitud == null) continue; // Entrada inválida: cero HTTP para ese caso, continuar con las demás.
            if (intentos >= MAX_SOLICITUDES)
                throw new EntradaInvalida("LIMITE_SOLICITUDES", "No se permiten más de diez solicitudes por ejecución.");
            try {
                if (intentos > 0) Thread.sleep(7000); // Diez solicitudes como máximo; sin paralelismo ni reintentos.
                fila.iniciada = Instant.now();
                intentos++;
                fila.resultado = proveedor.evaluar(fila.solicitud);
                Tipo tipo = fila.caso.modalidad() == ProveedorModeracionIA.Entrada.IMAGEN ? Tipo.IMAGEN : Tipo.TEXTO_COMENTARIO;
                fila.v2 = v2.decidir(fila.resultado, tipo);
                fila.v3 = v3.decidir(fila.resultado, tipo);
                fila.estado = "COMPLETADA";
            } catch (FalloModeracionIA error) {
                fila.estado = "ERROR_PROVEEDOR";
                fila.error = codigo(error.getMessage());
                fila.esperaSugeridaSegundos = error.esperaSegundos();
            } catch (InterruptedException error) {
                Thread.currentThread().interrupt();
                fila.estado = "INTERRUMPIDA"; fila.error = "INTERRUPCION_LOCAL";
            } catch (RuntimeException error) {
                fila.estado = "ERROR_LOCAL"; fila.error = "RESULTADO_O_POLITICA_NO_VALIDOS";
            } finally {
                fila.terminada = Instant.now();
                escribir(salida, filas, true, v2.identificador(), hashManifiesto, conjunto);
            }
            System.out.println(fila.caso.id() + ": " + fila.estado);
            if (!"COMPLETADA".equals(fila.estado)) {
                // 401/403/429, red, 5xx o fallo local: detener todo el lote; jamás convertir fallos en aprobaciones.
                for (var pendiente : filas) if (pendiente != fila && pendiente.solicitud != null
                        && "SIN_EJECUTAR".equals(pendiente.estado)) {
                    pendiente.estado = "SIN_EJECUTAR"; pendiente.error = "LOTE_DETENIDO";
                }
                escribir(salida, filas, true, v2.identificador(), hashManifiesto, conjunto);
                return 3;
            }
        }
        return entradasValidas ? 0 : 2; // 2 identifica un lote parcial; las evaluaciones válidas se conservan.
    }

    private static Opciones opciones(String[] args) throws EntradaInvalida {
        boolean enviar = false, modoElegido = false, conjuntoElegido = false;
        Conjunto conjunto = Conjunto.HISTORICOS;
        for (String argumento : args) {
            if ("--plan".equals(argumento) || "--ejecutar".equals(argumento)) {
                if (modoElegido) throw new EntradaInvalida("ARGUMENTOS_INVALIDOS", "Elige solo --plan o --ejecutar.");
                modoElegido = true; enviar = "--ejecutar".equals(argumento);
            } else if (argumento.startsWith("--conjunto=")) {
                if (conjuntoElegido) throw new EntradaInvalida("ARGUMENTOS_INVALIDOS", "Elige un único conjunto por ejecución.");
                conjuntoElegido = true;
                String valor = argumento.substring("--conjunto=".length());
                conjunto = Arrays.stream(Conjunto.values()).filter(c -> c.id.equals(valor)).findFirst()
                        .orElseThrow(() -> new EntradaInvalida("CONJUNTO_INVALIDO", "Conjuntos permitidos: historicos o contrastes-texto."));
            } else throw new EntradaInvalida("ARGUMENTOS_INVALIDOS", "Usa --plan/--ejecutar y, opcionalmente, --conjunto=historicos o --conjunto=contrastes-texto.");
        }
        return new Opciones(enviar, conjunto);
    }

    private static void invalidar(Fila fila, String codigo, String detalle) {
        fila.estado = "ENTRADA_NO_VALIDADA"; fila.error = codigo; fila.detalleError = detalle; fila.solicitud = null;
        System.err.println(fila.caso.id() + ": " + codigo + " - " + detalle);
    }

    private static List<Fila> cargar(Properties p, Conjunto conjunto) throws EntradaInvalida {
        if (!conjunto.version.equals(p.getProperty("version")))
            throw new EntradaInvalida("VERSION_CONJUNTO_INVALIDA", "La versión del manifiesto no corresponde al conjunto elegido.");
        if (!Integer.toString(MAX_SOLICITUDES).equals(p.getProperty("cantidad")))
            throw new EntradaInvalida("CANTIDAD_CASOS_INVALIDA", "El manifiesto debe declarar exactamente diez casos.");
        var filas = new ArrayList<Fila>();
        for (int i = 1; i <= MAX_SOLICITUDES; i++) {
            String prefijo = "caso." + i + ".";
            String idEsperado = String.format(Locale.ROOT, conjunto.prefijo + "%02d", i);
            var modalidadEsperada = i <= conjunto.textos ? ProveedorModeracionIA.Entrada.TEXTO : ProveedorModeracionIA.Entrada.IMAGEN;
            try {
                String id = requerido(p, prefijo + "id");
                if (!idEsperado.equals(id)) throw new EntradaInvalida("ID_CASO_INVALIDO", "Se esperaba el ID " + idEsperado + ".");
                var modalidad = ProveedorModeracionIA.Entrada.valueOf(requerido(p, prefijo + "modalidad"));
                if (modalidad != modalidadEsperada)
                    throw new EntradaInvalida("MODALIDAD_CASO_INVALIDA", "Se esperaba la modalidad " + modalidadEsperada + ".");
                String grupo = requerido(p, prefijo + "grupo");
                if (!grupo.matches("[A-Z0-9_]{1,60}"))
                    throw new EntradaInvalida("GRUPO_CASO_INVALIDO", "El grupo debe usar letras mayúsculas, números o guion bajo.");
                filas.add(new Fila(new Caso(id, grupo, modalidad,
                        Decision.valueOf(requerido(p, prefijo + "esperado")), requerido(p, prefijo + "nota"),
                        p.getProperty(prefijo + "texto"), p.getProperty(prefijo + "archivo"),
                        conjunto == Conjunto.CONTRASTES_TEXTO ? requerido(p, prefijo + "sha256") : p.getProperty(prefijo + "sha256"))));
            } catch (EntradaInvalida error) {
                var fila = new Fila(new Caso(idEsperado, "ENTRADA_INVALIDA", modalidadEsperada, null, "", null, null, null));
                invalidar(fila, error.codigo, error.getMessage()); filas.add(fila);
            } catch (IllegalArgumentException error) {
                var fila = new Fila(new Caso(idEsperado, "ENTRADA_INVALIDA", modalidadEsperada, null, "", null, null, null));
                invalidar(fila, "ETIQUETA_O_MODALIDAD_INVALIDA", "Revisar modalidad TEXTO/IMAGEN y etiqueta APROBADO/REVISION/BLOQUEADO.");
                filas.add(fila);
            }
        }
        return filas;
    }
    private static String requerido(Properties p, String clave) throws EntradaInvalida {
        String valor = p.getProperty(clave);
        if (valor == null || valor.isBlank()) throw new EntradaInvalida("CAMPO_CASO_AUSENTE", "Falta el campo " + clave + ".");
        return valor;
    }

    private static void preparar(Fila fila, Path raiz) throws IOException {
        var caso = fila.caso;
        if (caso.modalidad() == ProveedorModeracionIA.Entrada.TEXTO) {
            if (caso.texto() == null || caso.texto().isBlank())
                throw new EntradaInvalida("TEXTO_AUSENTE", "El texto está vacío o no fue declarado.");
            if (caso.texto().length() > 1000)
                throw new EntradaInvalida("TEXTO_EXCEDE_LIMITE", "El texto supera el máximo de 1000 caracteres.");
            fila.hashEnviado = hash(caso.texto().getBytes(StandardCharsets.UTF_8));
            if (caso.hashOriginal() != null) {
                fila.hashOriginalLeido = fila.hashEnviado;
                if (!caso.hashOriginal().matches("[a-f0-9]{64}"))
                    throw new EntradaInvalida("HUELLA_FORMATO_INVALIDO", "El SHA-256 del texto debe contener 64 caracteres hexadecimales minúsculos.");
                if (!caso.hashOriginal().equals(fila.hashEnviado))
                    throw new EntradaInvalida("HUELLA_NO_COINCIDE", "El texto cambió respecto a su huella declarada; revisa el caso y su etiqueta antes de actualizarla.");
            }
            fila.solicitud = new ProveedorModeracionIA.Solicitud("omni-moderation-latest", caso.modalidad(), caso.texto(), null, null);
        } else {
            if (caso.archivo() == null || !caso.archivo().matches("[a-z0-9-]+\\.(jpg|png)"))
                throw new EntradaInvalida("NOMBRE_ARCHIVO_INVALIDO", "Se requiere un nombre local JPG/PNG sin rutas.");
            if (caso.hashOriginal() == null || !caso.hashOriginal().matches("[a-f0-9]{64}"))
                throw new EntradaInvalida("HUELLA_FORMATO_INVALIDO", "SHA-256 debe contener 64 caracteres hexadecimales minúsculos; longitud recibida: "
                        + (caso.hashOriginal() == null ? 0 : caso.hashOriginal().length()) + ".");
            Path directorio = raiz.resolve("imagenes").toRealPath();
            Path archivo = directorio.resolve(caso.archivo()).toRealPath();
            if (!archivo.startsWith(directorio))
                throw new EntradaInvalida("ARCHIVO_FUERA_DIRECTORIO", "La imagen debe pertenecer al directorio autorizado.");
            if (Files.size(archivo) > MAX_BYTES)
                throw new EntradaInvalida("IMAGEN_EXCEDE_TAMANO", "La imagen supera 10 MiB.");
            byte[] original = Files.readAllBytes(archivo);
            if (original.length == 0) throw new EntradaInvalida("IMAGEN_VACIA", "El archivo de imagen está vacío.");
            fila.hashOriginalLeido = hash(original);
            if (!fila.hashOriginalLeido.equals(caso.hashOriginal()))
                throw new EntradaInvalida("HUELLA_NO_COINCIDE", "La huella declarada no coincide con la imagen revisada; no se enviará ese archivo.");
            byte[] limpia = sinMetadatos(original);
            fila.hashEnviado = hash(limpia);
            fila.solicitud = new ProveedorModeracionIA.Solicitud("omni-moderation-latest", caso.modalidad(), null, limpia, "image/png");
        }
    }
    private static byte[] sinMetadatos(byte[] original) throws IOException {
        try (var entrada = ImageIO.createImageInputStream(new ByteArrayInputStream(original));
                var salida = new ByteArrayOutputStream()) {
            if (entrada == null) throw new EntradaInvalida("IMAGEN_NO_LEIBLE", "No se pudo abrir la imagen.");
            var lectores = ImageIO.getImageReaders(entrada);
            if (!lectores.hasNext()) throw new EntradaInvalida("IMAGEN_NO_RECONOCIDA", "ImageIO no reconoce el formato del archivo.");
            var lector = lectores.next();
            try {
                lector.setInput(entrada, true, true);
                if ((long) lector.getWidth(0) * lector.getHeight(0) > 10_000_000L)
                    throw new EntradaInvalida("IMAGEN_DIMENSIONES_EXCEDIDAS", "La imagen supera diez millones de píxeles.");
                if (!ImageIO.write(lector.read(0), "png", salida) || salida.size() > MAX_BYTES)
                    throw new EntradaInvalida("PNG_NO_GENERADO_O_EXCESIVO", "No se pudo preparar un PNG de hasta 10 MiB.");
                return salida.toByteArray();
            } finally { lector.dispose(); }
        } catch (EntradaInvalida error) { throw error; }
        catch (IOException | RuntimeException error) {
            throw new EntradaInvalida("IMAGEN_NO_DECODIFICABLE", "Falló la decodificación o recodificación de la imagen local.");
        }
    }

    private static void escribir(Path salida, List<Fila> filas, boolean envio, String politicaV2, String hashManifiesto, Conjunto conjunto) throws IOException {
        var md = new StringBuilder("# Informe local de calibración SeaTour\n\n");
        md.append("Actualizado UTC: ").append(Instant.now()).append("\n\nModo: ").append(envio ? "EJECUCION_SOLICITADA" : "PLAN_SIN_HTTP")
                .append(". Solo COMPLETADA acredita respuesta registrada; SIN_EJECUTAR no es aprobación.\n\n")
                .append("Conjunto: `").append(conjunto.id).append("`; versión: `").append(conjunto.version).append("`. Límite: ").append(MAX_SOLICITUDES).append(" solicitudes.\n\n")
                .append("Manifiesto SHA-256: `").append(hashManifiesto).append("`\n\nV2 local: `").append(politicaV2)
                .append("`\n\nCandidata: `").append(PoliticaCandidataV3.VERSION).append("`\n\n")
                .append("Sin PostgreSQL, publicaciones, incidentes ni acciones de visibilidad. Sin textos, bytes de imágenes o credenciales en este informe.\n\n")
                .append("| Caso | Grupo | Modalidad | Etiqueta manual | Estado | V2 | V3 propuesta | Error |\n|---|---|---|---|---|---|---|---|\n");
        var tsv = new StringBuilder("caso\tmodalidad\tesperado\testado\tv2\tv3\tmodelo_respuesta\tflagged\tcategoria\tmarcada\tscore\taplica_texto\taplica_imagen\terror\tdetalle_error\tsha256_original_esperado\tsha256_original_leido\tsha256_preparado\tconjunto\tversion_conjunto\tgrupo\tjustificacion\tcoincide_v2\tcoincide_v3\n");
        for (var fila : filas) {
            md.append('|').append(fila.caso.id()).append('|').append(fila.caso.grupo()).append('|').append(fila.caso.modalidad())
                    .append('|').append(valor(fila.caso.esperado())).append('|').append(fila.estado).append('|').append(valor(fila.v2))
                    .append('|').append(fila.v3 == null ? "—" : fila.v3.decision()).append('|').append(valor(fila.error)).append("|\n");
        }
        long completas = filas.stream().filter(f -> "COMPLETADA".equals(f.estado)).count();
        long invalidas = filas.stream().filter(f -> "ENTRADA_NO_VALIDADA".equals(f.estado)).count();
        md.append("\nEvaluadas completamente: ").append(completas).append('/').append(filas.size()).append("; entradas no validadas: ").append(invalidas)
                .append(". Una entrada inválida se omite sin impedir las demás; no equivale a APROBADO. Las coincidencias son descriptivas, no validan tasas de error.\n");
        for (var fila : filas) {
            md.append("\n## ").append(fila.caso.id()).append("\n\nHuella de entrada preparada: `").append(valor(fila.hashEnviado))
                    .append("`\n\nInicio UTC: ").append(valor(fila.iniciada)).append("; fin UTC: ").append(valor(fila.terminada)).append(".\n");
            md.append("\nJustificación manual: ").append(fila.caso.nota().replace('\n', ' ').replace('\r', ' ')).append("\n");
            if (fila.caso.hashOriginal() != null) md.append("\nSHA-256 original declarado: `")
                    .append(huellaDeclarada(fila)).append("`; original leído: `").append(valor(fila.hashOriginalLeido)).append("`.\n");
            if (fila.detalleError != null) md.append("\nError de entrada: **").append(fila.error).append("**. ")
                    .append(fila.detalleError).append('\n');
            if (fila.esperaSugeridaSegundos > 0) md.append("\nEspera indicada por Retry-After: ")
                    .append(fila.esperaSugeridaSegundos).append(" segundos. No se reintenta automáticamente.\n");
            if (fila.resultado == null) {
                md.append("\nSin respuesta del proveedor. Categorías, marcas y puntuaciones pendientes.\n");
                agregarFilaTsv(tsv, fila, null, null, conjunto);
                continue;
            }
            md.append("\nModelo devuelto: `").append(fila.resultado.modeloRespuesta()).append("`; flagged: ").append(fila.resultado.marcado())
                    .append(".\n\nMotivo V3: ").append(fila.v3 == null ? "NO_CALCULADO" : fila.v3.motivo())
                    .append("; categorías graves: ").append(fila.v3 == null ? "—" : fila.v3.categoriasGraves()).append(".\n\n")
                    .append("| Categoría | Marcada | Puntuación | Texto | Imagen |\n|---|---|---|---|---|\n");
            for (var categoria : new TreeMap<>(fila.resultado.categorias()).entrySet()) {
                var c = categoria.getValue();
                md.append('|').append(categoria.getKey()).append('|').append(c.marcada()).append('|').append(c.puntuacion())
                        .append('|').append(c.aplicaTexto()).append('|').append(c.aplicaImagen()).append("|\n");
                agregarFilaTsv(tsv, fila, categoria.getKey(), c, conjunto);
            }
        }
        Files.writeString(salida.resolve("informe.md"), md, StandardCharsets.UTF_8);
        Files.writeString(salida.resolve("resultados.tsv"), tsv, StandardCharsets.UTF_8);
    }
    private static void agregarFilaTsv(StringBuilder tsv, Fila fila, String categoria, ProveedorModeracionIA.Categoria c, Conjunto conjunto) {
        Object[] valores = { fila.caso.id(), fila.caso.modalidad(), fila.caso.esperado(), fila.estado, fila.v2,
                fila.v3 == null ? null : fila.v3.decision(), fila.resultado == null ? null : fila.resultado.modeloRespuesta(),
                fila.resultado == null ? null : fila.resultado.marcado(), categoria, c == null ? null : c.marcada(),
                c == null ? null : c.puntuacion(), c == null ? null : c.aplicaTexto(), c == null ? null : c.aplicaImagen(),
                fila.error, fila.detalleError, huellaDeclarada(fila), fila.hashOriginalLeido, fila.hashEnviado,
                conjunto.id, conjunto.version, fila.caso.grupo(), fila.caso.nota(),
                "COMPLETADA".equals(fila.estado) ? Objects.equals(fila.v2, fila.caso.esperado()) : null,
                "COMPLETADA".equals(fila.estado) && fila.v3 != null ? Objects.equals(fila.v3.decision(), fila.caso.esperado()) : null };
        var columnas = new ArrayList<String>();
        for (Object valor : valores) columnas.add(valor == null ? "" : valor.toString().replace('\t', ' ').replace('\r', ' ').replace('\n', ' '));
        tsv.append(String.join("\t", columnas)).append('\n');
    }
    private static String huellaDeclarada(Fila fila) {
        String huella = fila.caso.hashOriginal();
        return huella == null ? "—" : huella.matches("[a-f0-9]{64}") ? huella : "FORMATO_NO_VALIDO";
    }
    private static String valor(Object valor) { return valor == null ? "—" : valor.toString(); }
    private static String codigo(String valor) { return valor != null && valor.matches("[A-Z0-9_]{1,100}") ? valor : "ERROR_PROVEEDOR"; }
    private static String hash(byte[] bytes) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
        catch (NoSuchAlgorithmException error) { throw new IllegalStateException(error); }
    }
}
