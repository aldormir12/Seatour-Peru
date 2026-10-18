# Experiencias: contrato para construir las plantillas Tailwind

## Estado de esta entrega

Rutas públicas `/experiencias` y `/experiencias/:id`, con carga diferida y renderizado cliente
en SSR. No requieren guards: el feed y el detalle son públicos. El layout propio incorpora
ReservasNav, que ya contiene sesión, perfil y campanita. Hay enlaces desde la portada y desde
la navegación compartida. La campanita usa RouterLink al detalle Angular, no al JSON.
El retorno tras login admite ambas rutas para cualquier rol autenticado.

Las plantillas son vacías o estructurales mínimas, y todos los CSS están vacíos. No están
terminados la presentación, formularios, botones, confirmaciones, foco del modal ni navegación
por teclado del carrusel: deben construirse con Tailwind sobre la lógica disponible.
Los métodos eliminar ejecutan la acción; la interfaz debe pedir confirmación antes de llamarlos.
Se mantienen los componentes de navegación actuales sin rediseñarlos.

Todos los archivos siguientes están bajo `seatour-frontend-angular/src/app/`.
Salvo los campos de formulario indicados, los estados son signals y se leen con `estado()`.
Los input también se leen como funciones y los output se enlazan con `(evento)="metodo($event)"`.

## Archivos de componentes

Cada nombre base tiene exactamente tres archivos: `.ts`, `.html` y `.css`, en
`components/experiencias/`. Las clases son standalone.

| Base del archivo | Clase / selector | Función |
| --- | --- | --- |
| experiencias-layout | ExperienciasLayout / app-experiencias-layout | Navegación y router-outlet |
| experiencias-feed | ExperienciasFeed / app-experiencias-feed | Feed paginado y editor |
| experiencia-detalle | ExperienciaDetalle / app-experiencia-detalle | Parámetro :id, detalle y editor |
| publicacion-experiencia | PublicacionExperiencia / app-publicacion-experiencia | Tarjeta, permisos y eventos |
| carrusel-experiencia | CarruselExperiencia / app-carrusel-experiencia | Fotografía seleccionada |
| comentarios-experiencia | ComentariosExperiencia / app-comentarios-experiencia | Lista y CRUD propio |
| me-gusta-experiencia | MeGustaExperiencia / app-me-gusta-experiencia | Reacción autenticada |
| editor-experiencia | EditorExperiencia / app-editor-experiencia | Estado del modal y guardado secuencial |

### Feed: experiencias-feed.ts

- Signals: `publicaciones`, `cargando`, `eliminando` (ID o null), `error`, `haySiguiente`.
- `permisos`: servicio compartido; `editor()`: instancia de EditorExperiencia o undefined.
- Métodos: `recargar()`, `cargarMas()`, `abrirCrear()`, `abrirEditar(publicacion)`,
  `actualizar(publicacion)`, `eliminar(publicacion)`.
- Al inicializar carga la primera página. cargarMas acumula y deduplica por ID.
- El HTML ya conecta los eventos de tarjeta y editor. Añadir controles de carga, vacío,
  error, creación, paginación y confirmación de eliminación.

### Detalle: experiencia-detalle.ts

- Signals: `publicacion` (DTO o null), `cargando`, `eliminando`, `error`.
- `permisos`, `editor()`.
- Métodos: `recargar()`, `abrirEditar(publicacion)`, `actualizar(publicacion)`, `eliminar(publicacion)`.
- Reacciona a cambios de :id, valida enteros positivos seguros y cancela lecturas anteriores.
  Un 404 se muestra en error; una eliminación propia vuelve a /experiencias.
- El HTML activa los comentarios y conecta el editor. Añadir estados y enlaces de regreso.

### Tarjeta: publicacion-experiencia.ts

- Inputs: `publicacion` (PublicacionExperiencia, obligatorio), `mostrarComentarios` (boolean, false).
- Computed: `puedeGestionar`; servicio `permisos`.
- Outputs: `editar`, `eliminar`, `actualizada`, todos con el DTO de publicación.
- Métodos: `solicitarEdicion()`, `solicitarEliminacion()`, `actualizarMeGusta(respuesta)`,
  `actualizarComentarios(delta)`.
- El HTML mínimo conecta carrusel, me gusta y comentarios. Los botones propios deben usar
  puedeGestionar() y solicitarEdicion()/solicitarEliminacion(), no comparar nombres.
- Importa RouterLink y DatePipe para las plantillas.

### Carrusel: carrusel-experiencia.ts

- Input: `fotografias` (FotografiaExperiencia[], por defecto []).
- Signals/computed: `indice`, `indiceActual`, `actual` (fotografía o null), `total`,
  `hayAnterior`, `haySiguiente`.
- Métodos: `anterior()`, `siguiente()`, `irA(indice)`; índices desde cero, sin bucle circular.
- Cada fotografía incluye `id`, `posicion` (1..5 en la BD) y `url` relativa de la API.
  Usar url en img.src; no construir rutas del disco. Añadir etiquetas accesibles y controles.

### Me gusta: me-gusta-experiencia.ts

- Inputs: `publicacionId` (number obligatorio), `total` (number, 0).
- Signals: `estado` (true/false/null), `ocupado`, `error`; servicio `permisos`.
- Output: `cambiado`, con MeGustaRespuesta { publicacionId, meGusta, total }.
- Métodos: `dar()`, `quitar()`, `alternar()`.
- **null significa desconocido**, no false: la API existente no ofrece GET de reacción propia
  ni meGustaMio en el feed. No se presenta un estado inicial inventado. dar/quitar son
  explícitos e idempotentes; alternar con null primero da me gusta. Tras la respuesta se conoce
  el estado durante esta instancia. Al cambiar publicación o sesión se vuelve a null.
- El padre actualiza el contador desde cambiado. Deshabilitar mientras ocupado() y distinguir
  visualmente el estado desconocido, o usar acciones explícitas hasta ampliar esa API.
- Sin sesión, una acción dirige al login con returnUrl; no intenta escribir anónimamente.

### Comentarios: comentarios-experiencia.ts

- Input: `publicacionId` (number obligatorio).
- Signals: `comentarios`, `cargando`, `ocupado`, `error`, `haySiguiente`, `editando` (DTO o null).
- Campos normales para ngModel: `texto`, `textoEdicion`.
- Servicio `permisos`; output `cambioCantidad` (+1 al crear, -1 al eliminar).
- Métodos: `recargar()`, `cargarMas()`, `crear()`, `comenzarEdicion(comentario)`,
  `cancelarEdicion()`, `guardarEdicion()`, `eliminar(comentario)`.
- Se carga al recibir publicacionId. Texto recortado de 1..500 caracteres; Angular valida
  y el backend vuelve a comprobar longitud, autoría y visibilidad. Las ediciones mandan version.
- FormsModule está importado. Ejemplo: `[(ngModel)]="texto"` y `maxlength="500"`.
  Mostrar edición/eliminación solo si `permisos.esAutor(comentario.autorId)`.
- Tras crear/eliminar recarga la primera página cronológica. Ante 409, recargar antes de
  volver a editar. No se reintenta POST automáticamente: cada POST es un comentario nuevo.

### Modal: editor-experiencia.ts

- Signals/computed: `abierto`, `publicacion`, `reservas`, `cargandoReservas`, `guardando`,
  `error`, `pendientes`, `fotografias`, `esEdicion`, `cuposFotos`.
- Campos normales para ngModel: `descripcion` (string), `reservaId` (number o null).
- Servicio `permisos`.
- Outputs: `actualizada` (por cada operación persistida), `guardada` (guardado completo),
  `cerrado` (void).
- Métodos: `abrirCrear(reservaId = null)`, `abrirEditar(publicacion)`, `cerrar()`,
  `cargarReservas()`, `seleccionarFotos(evento)`, `agregarFotos(archivos: File[])`,
  `quitarPendiente(indice)`, `eliminarFoto(fotoId)`, `guardar()`, `recargarPublicacion()`.
- Cada pendiente contiene `archivo` (File) y `preview` (object URL). Se liberan las previews
  al quitar, cerrar o destruir. Selección: input type=file multiple accept=image/jpeg,image/png.
- Descripción obligatoria de 1..1000 caracteres. Hasta cinco fotos entre existentes y
  pendientes, JPG/JPEG/PNG, no vacías y máximo 5 MB por archivo. El servidor valida contenido.
- Selector de reserva: usar `[ngValue]="reserva.id"` para conservar tipo number.
  Se muestran reservas propias CONFIRMADAS con salida COMPLETADA. El endpoint existente no
  informa cuáles ya tienen publicación activa; el backend rechaza esas reservas con 409.
- guardar crea/edita el texto y después sube cada foto secuencialmente. Conserva ID, versión
  y pendientes si falla una foto. Puede reintentarse sin crear otra publicación mientras el
  modal siga abierto. No hay transacción global texto+fotos ni rollback al cerrar.
- eliminarFoto aplica inmediatamente en servidor; cerrar no lo deshace. Solicitar confirmación
  antes de invocarlo. recargarPublicacion actualiza versión y fotos conservando el texto escrito.
- No permitir cerrar ni modificar archivos mientras guardando(). El diálogo todavía necesita
  foco inicial, trampa/restauración de foco y Escape, además del diseño Tailwind.

## Servicios y modelos

En `services/experiencias/`:

| Archivo / clase | API disponible |
| --- | --- |
| experiencias.service.ts / ExperienciasService | feed(pagina=0,tamanio=20), detalle(id), crear(reservaId,descripcion), editar(publicacion,descripcion), eliminar(id), subirFoto(id,archivo), eliminarFoto(id,fotoId), reservasCompletadas() |
| experiencias-interacciones.service.ts / ExperienciasInteraccionesService | darMeGusta(id), quitarMeGusta(id), comentarios(id,pagina=0,tamanio=20), comentar(id,texto), editarComentario(id,comentario,texto), eliminarComentario(id,comentarioId) |
| experiencias-permisos.service.ts / ExperienciasPermisosService | usuario(), puedeInteractuar(), esCliente(), esAdmin(), esAutor(autorId), puedeEditarPublicacion(autorId), iniciarSesion() |
| experiencias-error.ts | errorExperiencias(error: unknown): string |
| experiencias.models.ts | FotografiaExperiencia, PublicacionExperiencia, ComentarioExperiencia, PublicacionesPagina, ComentariosPagina, MeGustaRespuesta, FotoPendiente |

Los métodos HTTP devuelven Observable; el interceptor JWT actual los autentica bajo /api.
Los componentes cancelan suscripciones al destruirse. No hay guards de rol sobre la lectura
pública. La creación/edición de publicaciones requiere CLIENTE y autoría, las interacciones
admiten cualquier rol autenticado. El backend sigue siendo la autoridad para cada operación.
No se ha creado interfaz de moderación ADMIN en esta entrega.

PublicacionExperiencia expone id, autorId, autorNombre, tourId, tourNombre, descripcion,
creadaEn, actualizadaEn, fotografias, meGusta, comentarios y version. ComentarioExperiencia
expone id, autorId, autorNombre, texto, creadaEn, actualizadaEn y version.

## Otros archivos modificados

- `app.routes.ts`: layout y dos rutas públicas con carga diferida.
- `app.routes.server.ts`: renderizado cliente de ambas rutas.
- `navigation.ts`: retorno al feed/detalle después del login para cualquier rol.
- `components/reservas/reservas-nav.ts`: enlace de menú y campanita al detalle Angular.
- `components/inicio/inicio.html`: enlace público desde la portada.
- `docs/EXPERIENCIAS_INTERACCIONES.md`: destino actualizado de la notificación.

Ajuste mínimo aditivo del backend, bajo `src/main/java/com/seatour/seatour/`:

- `dto/experiencias/PublicacionRespuesta.java` y `ComentarioRespuesta.java`: añaden autorId,
  conservando constructores anteriores; sin modificar tablas ni endpoints.
- `service/experiencias/PublicacionRespuestaService.java` y `ComentarioExperienciaService.java`:
  completan autorId desde las relaciones existentes. El backend debe reiniciarse posteriormente
  para entregar ese campo; si falta, Angular no muestra controles de autoría.

No se ejecutaron pruebas, builds, compilaciones, commits ni pushes. La revisión fue estática.
No se ejecutó SQL ni se modificaron configuraciones o datos de PostgreSQL.
