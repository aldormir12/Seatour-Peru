package com.seatour.seatour.controller;

import com.seatour.seatour.security.UsuarioPrincipal;
import com.seatour.seatour.service.FotoPerfilService;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/usuarios/me/foto")
public class FotoPerfilController {
    private final FotoPerfilService fotos;
    public FotoPerfilController(FotoPerfilService fotos) { this.fotos = fotos; }
    @GetMapping
    public ResponseEntity<byte[]> consultar(@AuthenticationPrincipal UsuarioPrincipal actor) {
        return fotos.consultar(actor == null ? null : actor.datos()).map(this::imagen)
                .orElseGet(() -> ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build());
    }
    @PutMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<byte[]> guardar(@AuthenticationPrincipal UsuarioPrincipal actor, @RequestPart("archivo") MultipartFile archivo) {
        return imagen(fotos.guardar(actor == null ? null : actor.datos(), archivo));
    }
    @DeleteMapping
    public ResponseEntity<Void> eliminar(@AuthenticationPrincipal UsuarioPrincipal actor) {
        fotos.eliminar(actor == null ? null : actor.datos());
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }
    private ResponseEntity<byte[]> imagen(FotoPerfilService.Imagen foto) {
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(foto.tipo()))
                .cacheControl(CacheControl.noStore()).header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"perfil\"")
                .varyBy(HttpHeaders.AUTHORIZATION).body(foto.contenido());
    }
}
