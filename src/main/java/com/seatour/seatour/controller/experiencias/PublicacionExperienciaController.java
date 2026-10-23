package com.seatour.seatour.controller.experiencias;

import com.seatour.seatour.dto.experiencias.*;
import com.seatour.seatour.security.UsuarioPrincipal;
import com.seatour.seatour.service.experiencias.*;
import jakarta.validation.Valid;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.net.URI;

@RestController
@RequestMapping("/api/experiencias")
public class PublicacionExperienciaController {
    private final ConsultaPublicacionService consultas;
    private final EscrituraPublicacionService escritura;
    private final ElegibilidadExperienciaService elegibilidad;
    public PublicacionExperienciaController(ConsultaPublicacionService consultas, EscrituraPublicacionService escritura,
            ElegibilidadExperienciaService elegibilidad) {
        this.consultas = consultas; this.escritura = escritura; this.elegibilidad = elegibilidad;
    }
    @GetMapping("/reservas-disponibles")
    public ResponseEntity<java.util.List<Long>> reservasDisponibles(@AuthenticationPrincipal UsuarioPrincipal actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(elegibilidad.reservasDisponibles(actor == null ? null : actor.datos()));
    }
    @GetMapping
    public ResponseEntity<PublicacionesPagina> feed(@RequestParam(defaultValue = "0") int pagina,
            @RequestParam(defaultValue = "20") int tamanio,
            @RequestParam(defaultValue = "false") boolean soloMias,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(consultas.feed(pagina, tamanio, soloMias, actor == null ? null : actor.datos()));
    }
    @GetMapping("/tours-mas-compartidos")
    public ResponseEntity<java.util.List<TourMasCompartidoRespuesta>> toursMasCompartidos() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(consultas.toursMasCompartidos());
    }
    @GetMapping("/mi-actividad")
    public ResponseEntity<ActividadExperienciaRespuesta.Pagina> miActividad(
            @RequestParam(defaultValue = "TODAS") String filtro,
            @RequestParam(defaultValue = "false") boolean antiguas,
            @RequestParam(defaultValue = "0") int pagina, @RequestParam(defaultValue = "20") int tamanio,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
                consultas.miActividad(filtro, antiguas, pagina, tamanio, actor == null ? null : actor.datos()));
    }
    @GetMapping("/{id}")
    public ResponseEntity<PublicacionRespuesta> detalle(@PathVariable Long id) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(consultas.detalle(id));
    }
    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<PublicacionRespuesta> crear(@Valid @RequestBody PublicacionCreacion datos,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        var respuesta = escritura.crear(datos, actor == null ? null : actor.datos());
        return ResponseEntity.created(URI.create("/api/experiencias/" + respuesta.id())).body(respuesta);
    }
    @PutMapping(value = "/{id}", consumes = MediaType.APPLICATION_JSON_VALUE)
    public PublicacionRespuesta editar(@PathVariable Long id, @Valid @RequestBody PublicacionEdicion datos,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        return escritura.editar(id, datos, actor == null ? null : actor.datos());
    }
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void eliminar(@PathVariable Long id, @AuthenticationPrincipal UsuarioPrincipal actor) {
        escritura.eliminar(id, actor == null ? null : actor.datos());
    }
}
