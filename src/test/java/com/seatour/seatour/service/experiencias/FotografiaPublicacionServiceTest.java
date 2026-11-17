package com.seatour.seatour.service.experiencias;

import com.seatour.seatour.model.experiencias.FotografiaExperiencia;
import com.seatour.seatour.model.experiencias.PublicacionExperiencia;
import com.seatour.seatour.repository.experiencias.*;
import com.seatour.seatour.service.experiencias.ia.ColaModeracionIA;
import com.seatour.seatour.service.experiencias.ia.ConfiguracionModeracionIA;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import java.util.Optional;
import java.util.List;
import com.seatour.seatour.dto.experiencias.PublicacionRespuesta;
import static org.mockito.Mockito.*;

class FotografiaPublicacionServiceTest {
    @Test
    void conservaOriginalCuandoExisteEvidenciaHistoricaIA() {
        verificarRetirada(true);
    }

    @Test
    void limpiaFotoSinEvidenciaSoloDespuesDelCommit() {
        verificarRetirada(false);
    }

    private void verificarRetirada(boolean evidencia) {
        var fotos = mock(FotografiaExperienciaRepository.class);
        var publicaciones = mock(PublicacionExperienciaRepository.class);
        var propiedad = mock(PropiedadPublicacionService.class);
        var respuestas = mock(PublicacionRespuestaService.class);
        var almacen = mock(AlmacenFotografiaExperiencia.class);
        var cola = mock(ColaModeracionIA.class);
        var config = mock(ConfiguracionModeracionIA.class);
        var evaluaciones = mock(EvaluacionModeracionIARepository.class);
        var publicacion = mock(PublicacionExperiencia.class);
        var foto = mock(FotografiaExperiencia.class);
        String nombre = "3332a369-bcfd-4d20-b526-73f2ebb5547f.jpg";
        when(propiedad.bloquearPropia(1L, null)).thenReturn(publicacion);
        when(fotos.findByIdAndPublicacion_Id(2L, 1L)).thenReturn(Optional.of(foto));
        when(foto.getArchivo()).thenReturn(nombre);
        when(respuestas.convertir(List.of(publicacion))).thenReturn(List.of(mock(PublicacionRespuesta.class)));
        when(evaluaciones.existsByArchivoImagen(nombre)).thenReturn(evidencia);
        TransactionSynchronizationManager.initSynchronization();
        try {
            new FotografiaPublicacionService(fotos, publicaciones, propiedad, respuestas,
                    almacen, cola, config, evaluaciones).eliminar(1L, 2L, null);
            verify(fotos).delete(foto);
            verifyNoInteractions(almacen);
            TransactionSynchronizationManager.getSynchronizations().forEach(s -> s.afterCommit());
            if (evidencia) verifyNoInteractions(almacen);
            else verify(almacen).eliminarSinFallar(nombre);
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }
}
