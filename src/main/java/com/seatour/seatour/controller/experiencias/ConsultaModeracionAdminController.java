package com.seatour.seatour.controller.experiencias;

import com.seatour.seatour.dto.experiencias.IncidentesDtos.*;
import com.seatour.seatour.dto.experiencias.FotografiaAdminRespuesta;
import com.seatour.seatour.security.UsuarioPrincipal;
import com.seatour.seatour.service.experiencias.ConsultaModeracionIaService;
import com.seatour.seatour.service.experiencias.ConsultaModeracionCoordinadaService;
import com.seatour.seatour.dto.experiencias.ModeracionCoordinadaDtos.LecturaCoordinada;
import com.seatour.seatour.service.experiencias.ConsultaFotografiaService;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/admin/experiencias")
public class ConsultaModeracionAdminController {
    private final ConsultaModeracionIaService evaluaciones;
    private final ConsultaFotografiaService fotografias;
    private final ConsultaModeracionCoordinadaService coordinadas;
    public ConsultaModeracionAdminController(ConsultaModeracionIaService evaluaciones, ConsultaFotografiaService fotografias,
            ConsultaModeracionCoordinadaService coordinadas) {
        this.evaluaciones = evaluaciones; this.fotografias = fotografias;
        this.coordinadas = coordinadas;
    }
    @GetMapping("/incidentes/{id}/evaluaciones-coordinadas")
    public ResponseEntity<LecturaCoordinada> coordinadas(
            @PathVariable Long id, @RequestParam(defaultValue = "0") int pagina,
            @RequestParam(defaultValue = "20") int tamanio, @AuthenticationPrincipal UsuarioPrincipal actor) {
        return lectura(coordinadas.porIncidente(id, pagina, tamanio, actor == null ? null : actor.datos()));
    }
    @GetMapping("/incidentes/{id}/evaluaciones")
    public ResponseEntity<Pagina<EvaluacionIaDetalle>> porIncidente(@PathVariable Long id,
            @RequestParam(defaultValue = "0") int pagina, @RequestParam(defaultValue = "20") int tamanio,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        return lectura(evaluaciones.porIncidente(id, pagina, tamanio, actor == null ? null : actor.datos()));
    }
    @GetMapping("/{id}/evaluaciones")
    public ResponseEntity<Pagina<EvaluacionIaDetalle>> porContenido(@PathVariable Long id,
            @RequestParam(required = false) Long comentarioId, @RequestParam(defaultValue = "0") int pagina,
            @RequestParam(defaultValue = "20") int tamanio, @AuthenticationPrincipal UsuarioPrincipal actor) {
        return lectura(evaluaciones.porContenido(id, comentarioId, pagina, tamanio, actor == null ? null : actor.datos()));
    }
    @GetMapping("/{id}/fotos")
    public ResponseEntity<List<FotografiaAdminRespuesta>> fotografias(@PathVariable Long id, @AuthenticationPrincipal UsuarioPrincipal actor) {
        return lectura(fotografias.listarAdmin(id, actor == null ? null : actor.datos()));
    }
    @GetMapping("/{id}/fotos/{fotoId}")
    public ResponseEntity<byte[]> fotografia(@PathVariable Long id, @PathVariable Long fotoId, @AuthenticationPrincipal UsuarioPrincipal actor) {
        return fotografias.leerAdmin(id, fotoId, actor == null ? null : actor.datos());
    }
    @PostMapping("/{id}/fotos/{fotoId}/revelar")
    public ResponseEntity<byte[]> revelar(@PathVariable Long id, @PathVariable Long fotoId, @AuthenticationPrincipal UsuarioPrincipal actor) {
        return fotografias.revelarAdmin(id, fotoId, actor == null ? null : actor.datos());
    }
    private static <T> ResponseEntity<T> lectura(T datos) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(datos);
    }
}
