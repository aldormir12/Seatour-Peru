package com.seatour.seatour.controller.experiencias;

import com.seatour.seatour.dto.experiencias.PublicacionRespuesta;
import com.seatour.seatour.security.UsuarioPrincipal;
import com.seatour.seatour.service.experiencias.*;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/experiencias/{id}/fotos")
public class FotografiaExperienciaController {
    private final FotografiaPublicacionService escritura;
    private final ConsultaFotografiaService consulta;
    public FotografiaExperienciaController(FotografiaPublicacionService escritura, ConsultaFotografiaService consulta) {
        this.escritura = escritura; this.consulta = consulta;
    }
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public PublicacionRespuesta agregar(@PathVariable Long id, @RequestParam("archivo") java.util.List<MultipartFile> archivos,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        if (archivos.size() != 1)
            throw new org.springframework.web.server.ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Envía una fotografía por petición en el campo archivo; se permiten hasta cinco por publicación");
        return escritura.agregar(id, archivos.getFirst(), actor == null ? null : actor.datos());
    }
    @GetMapping("/{fotoId}")
    public ResponseEntity<byte[]> leer(@PathVariable Long id, @PathVariable Long fotoId) {
        return consulta.leer(id, fotoId);
    }
    @DeleteMapping("/{fotoId}")
    public PublicacionRespuesta eliminar(@PathVariable Long id, @PathVariable Long fotoId,
            @AuthenticationPrincipal UsuarioPrincipal actor) {
        return escritura.eliminar(id, fotoId, actor == null ? null : actor.datos());
    }
}
