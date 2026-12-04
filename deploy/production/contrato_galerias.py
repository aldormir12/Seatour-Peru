"""Impide publicar una revisión anterior al soporte de galerías persistentes."""

GALLERY_CONTRACT = {
    'src/main/java/com/seatour/seatour/model/Tour.java': ('tour_imagenes_adicionales', 'imagenesAdicionales'),
    'src/main/java/com/seatour/seatour/model/Embarcacion.java': ('embarcacion_imagenes_adicionales', 'imagenesAdicionales'),
    **{'src/main/java/com/seatour/seatour/dto/' + name + '.java': ('imagenesAdicionales',)
       for name in ('TourCreacion', 'TourActualizacion', 'TourRespuesta', 'EmbarcacionSolicitud',
                    'EmbarcacionRespuesta', 'EmbarcacionPublicaRespuesta')},
    'src/main/java/com/seatour/seatour/service/TourService.java': ('datos.imagenesAdicionales()',),
    'src/main/java/com/seatour/seatour/service/EmbarcacionService.java': ('datos.imagenesAdicionales()',),
}


def validate_gallery_contract(blobs):
    """Comprobar las fuentes elegidas, incluidas las extraídas de una revisión Git."""
    for name, markers in GALLERY_CONTRACT.items():
        content = blobs.get(name, b'').decode('utf-8-sig')
        if not all(marker in content for marker in markers):
            raise RuntimeError(
                'Regresión de galerías: el paquete selecciona fuentes sin soporte de fotos adicionales: '
                + name + '. Revisa los orígenes Git/workspace y hashes del manifiesto; '
                'no basta con actualizar el frontend.'
            )
