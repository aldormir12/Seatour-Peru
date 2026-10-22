# Bloque 7: galería compacta y visor ADMIN

Archivos de implementación: `admin-moderacion-inspeccion.ts`, `.html` y `.css`. No se cambian rutas, endpoints, DTO, acciones ni políticas IA.

## Presentación y acceso

Las fotos actuales de la publicación se muestran como miniaturas uniformes 4:3, con dos columnas en contenedores pequeños, tres desde 360 px y cuatro desde 480 px. Al seleccionarlas se abre un dialog nativo en la capa superior, con fondo oscuro e imagen completa mediante object-fit: contain. Las miniaturas pueden recortar la previsualización; el visor conserva la imagen sin recortes.

Incluye contador, anterior/siguiente, X, flechas izquierda/derecha, Inicio/Fin y Escape. Los extremos no envuelven la navegación. El foco queda en el diálogo y vuelve a la miniatura al cerrar; Escape no cierra el off-canvas. No se abre sobre una confirmación administrativa pendiente.

El montaje condicional del bloque C se mantiene: publicaciones cargan la galería; comentarios y respuestas solo la montan cuando el administrador solicita las fotografías del contexto. La instancia IA no solicita fotos. No se indica qué imagen causó el incidente: el contrato de listado fotográfico no lo establece.

## Solicitudes y memoria

Se reutilizan HttpClient, interceptor y endpoints ADMIN de listado y descarga Blob. Una foto cargada o en curso no vuelve a descargarse al abrirla, navegar o regresar a la miniatura. Actualizar fotos renueva el listado y conserva URLs y descargas de los IDs todavía presentes; las incorporaciones se descargan y las retiradas se cancelan y liberan.

Miniatura y visor comparten una sola URL. Cerrar únicamente el visor conserva las URLs porque las miniaturas siguen utilizándolas. Cerrar el contexto, el off-canvas o cambiar de incidente destruye/libera la galería: cancela descargas, cierra el visor y revoca las URLs. Las respuestas obsoletas se descartan antes de crear una URL mediante contexto, generación del listado y comprobación de vigencia de la foto. Los errores de decodificación liberan la URL defectuosa; Reintentar solicita de nuevo solo esa imagen. No se crean enlaces de descarga con credenciales ni URLs públicas para fotos ocultas.

## Limitaciones y verificación

El backend no ofrece miniaturas: se descargan los archivos originales y se reduce su presentación, sin ahorro del tamaño transferido. La caché dura lo que la galería montada; una nueva apertura del incidente puede requerir nuevas descargas. Las imágenes conservadas tras actualizar el listado se identifican por su ID, conforme al contrato existente. No hay zoom, edición ni recuperación de fotografías retiradas.

No se ejecutaron builds ni pruebas. Pendiente verificar visualmente tamaños, navegación por teclado y foco en navegador/móvil.
