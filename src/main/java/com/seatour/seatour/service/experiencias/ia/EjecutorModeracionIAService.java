package com.seatour.seatour.service.experiencias.ia;

import com.seatour.seatour.model.experiencias.EvaluacionModeracionIA.Tipo;
import com.seatour.seatour.service.experiencias.EvaluacionModeracionIAService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** La llamada al proveedor se realiza FUERA de transacciones; cada claim tiene token y vencimiento. */
@Service
public class EjecutorModeracionIAService {
    private final ConfiguracionModeracionIA config;
    private final ProveedorModeracionIA proveedor;
    private final EvaluacionModeracionIAService evaluaciones;
    private final EntradaModeracionIAService entradas;
    private final CuotaModeracionIA cuota;
    public EjecutorModeracionIAService(ConfiguracionModeracionIA config, ProveedorModeracionIA proveedor,
            EvaluacionModeracionIAService evaluaciones, EntradaModeracionIAService entradas, CuotaModeracionIA cuota) {
        this.config = config; this.proveedor = proveedor; this.evaluaciones = evaluaciones; this.entradas = entradas;
        this.cuota = cuota;
    }
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public void procesar(Long id) {
        if (!config.isEvaluacionHabilitada() || !proveedor.disponible()) {
            evaluaciones.noDisponible(id);
            return; // PENDIENTE, sin decisión, jamás APROBADO por ausencia de IA.
        }
        var trabajo = evaluaciones.tomar(id);
        if (trabajo == null) return;
        try {
            byte[] imagen = trabajo.tipo() == Tipo.IMAGEN ? entradas.imagen(trabajo.archivoImagen()) : null;
            if (imagen != null && !entradas.huella(imagen).equals(trabajo.huellaEntrada()))
                throw new IllegalStateException("La imagen cambió antes de evaluarse");
            var solicitud = new ProveedorModeracionIA.Solicitud(trabajo.modelo(),
                    imagen == null ? ProveedorModeracionIA.Entrada.TEXTO : ProveedorModeracionIA.Entrada.IMAGEN,
                    trabajo.texto(), imagen, imagen == null ? null : entradas.tipoMime(trabajo.archivoImagen()));
            var hasta = cuota.reservar();
            if (hasta != null) { evaluaciones.aplazar(id, trabajo.token(), hasta); return; }
            var resultado = proveedor.evaluar(solicitud);
            evaluaciones.completar(id, trabajo.token(), resultado);
        } catch (FalloModeracionIA error) {
            if ("OPENAI_HTTP_429".equals(error.getMessage())) cuota.pausar(Math.max(60, error.esperaSegundos()));
            if ("OPENAI_HTTP_401".equals(error.getMessage()) || "OPENAI_HTTP_403".equals(error.getMessage())) cuota.pausar(900);
            evaluaciones.fallar(id, trabajo.token(), error);
        } catch (Exception error) {
            // No guardar mensajes del proveedor que puedan contener credenciales, texto o imágenes.
            evaluaciones.fallar(id, trabajo.token(), new FalloModeracionIA("EVALUACION_FALLIDA", true, 0));
        }
    }
}
