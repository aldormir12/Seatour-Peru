package com.seatour.seatour.controller.experiencias;

import com.seatour.seatour.dto.experiencias.IncidentesDtos.*;
import com.seatour.seatour.model.experiencias.IncidenteExperiencia;
import com.seatour.seatour.model.experiencias.EventoModeracionExperiencia;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import com.seatour.seatour.security.UsuarioPrincipal;
import com.seatour.seatour.service.experiencias.IncidenteExperienciaService;
import jakarta.validation.Valid;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/experiencias/incidentes")
public class IncidenteExperienciaController {
    private final IncidenteExperienciaService incidentes;
    public IncidenteExperienciaController(IncidenteExperienciaService incidentes) { this.incidentes = incidentes; }

    @GetMapping
    public ResponseEntity<Pagina<IncidenteResumen>> listar(@RequestParam(required = false) IncidenteExperiencia.Estado estado,
            @RequestParam(defaultValue = "false") boolean pendientes,
            @RequestParam(required = false) TipoContenidoFiltro tipo,
            @RequestParam(required = false) EventoModeracionExperiencia.Origen origen,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate desde,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate hasta,
            @RequestParam(defaultValue = "0") int pagina, @RequestParam(defaultValue = "20") int tamanio,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        return lectura(incidentes.listar(estado, pendientes, tipo, origen, desde, hasta, pagina, tamanio, actor == null ? null : actor.datos()));
    }
    @GetMapping("/indicadores")
    public ResponseEntity<IndicadoresIncidentes> indicadores(@AuthenticationPrincipal UsuarioPrincipal actor) {
        return lectura(incidentes.indicadores(actor == null ? null : actor.datos()));
    }
    @GetMapping("/{id}")
    public ResponseEntity<IncidenteDetalle> detalle(@PathVariable Long id, @AuthenticationPrincipal UsuarioPrincipal actor) {
        return lectura(incidentes.detalle(id, actor == null ? null : actor.datos()));
    }
    @GetMapping("/{id}/denuncias")
    public ResponseEntity<Pagina<DenunciaDetalle>> denuncias(@PathVariable Long id,
            @RequestParam(defaultValue = "0") int pagina, @RequestParam(defaultValue = "20") int tamanio,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        return lectura(incidentes.denuncias(id, pagina, tamanio, actor == null ? null : actor.datos()));
    }
    @GetMapping("/{id}/eventos")
    public ResponseEntity<Pagina<EventoDetalle>> eventos(@PathVariable Long id,
            @RequestParam(defaultValue = "0") int pagina, @RequestParam(defaultValue = "20") int tamanio,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        return lectura(incidentes.eventos(id, pagina, tamanio, actor == null ? null : actor.datos()));
    }
    @PatchMapping(value = "/{id}", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<IncidenteDetalle> gestionar(@PathVariable Long id, @Valid @RequestBody GestionSolicitud datos,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        return lectura(incidentes.gestionar(id, datos, actor == null ? null : actor.datos()));
    }
    @PatchMapping(value = "/{id}/ocultacion-temporal", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<IncidenteDetalle> ocultarTemporalmente(@PathVariable Long id,
            @Valid @RequestBody OcultacionTemporalSolicitud datos, @AuthenticationPrincipal UsuarioPrincipal actor) {
        return lectura(incidentes.ocultarTemporalmente(id, datos, actor == null ? null : actor.datos()));
    }
    private static <T> ResponseEntity<T> lectura(T datos) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(datos);
    }
}
