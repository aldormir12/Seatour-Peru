# Denuncias e incidentes de Experiencias

## Despliegue

Preparada, NO aplicada: `sql/20261021_experiencias_denuncias_incidentes.sql`.
Aplicarla manualmente en PostgreSQL antes de arrancar con `ddl-auto=validate`.
Crea tres tablas y sus restricciones/índices, sin alterar publicaciones, comentarios,
respuestas, reservas ni usuarios. No hay cambios de configuración de Hibernate.
La migración es transaccional y reejecutable sobre su propio esquema; no corrige
automáticamente tablas preexistentes incompatibles. No se deben eliminar las tablas
para revertir un despliegue: contienen evidencia e historial.

## Denuncia pública autenticada

- POST /api/experiencias/{id}/denuncias
- POST /api/experiencias/{id}/comentarios/{comentarioId}/denuncias

Las respuestas utilizan su propio comentarioId y comparten el segundo endpoint.
Cualquier usuario autenticado puede denunciar. El autor de la denuncia siempre
procede de la sesión; no se acepta un denuncianteId en el cuerpo.

Cuerpo:

```json
{"motivo":"ACOSO","detalle":"Descripción opcional del motivo"}
```

Motivos: SPAM, ACOSO, ODIO, VIOLENCIA, CONTENIDO_SEXUAL, FRAUDE, OTRO.
Detalle opcional de hasta 1000 caracteres. No se filtra como comentario público:
puede contener citas necesarias para explicar el abuso. El filtro ofensivo del
contenido público sigue funcionando sin cambios.

Confirmación sin datos internos:

```json
{
  "codigo":"DENUNCIA_REGISTRADA",
  "mensaje":"Recibimos tu denuncia. Será revisada por el equipo.",
  "registrada":true,
  "yaRevisado":false,
  "medidasTomadas":false
}
```

- 201 DENUNCIA_REGISTRADA: se añadió una denuncia al ciclo actual.
- 200 YA_DENUNCIADO: misma persona y ciclo; no añade otra denuncia ni evento.
- 200 YA_REVISADO: expediente cerrado y contenido idéntico al revisado; no
  añade denuncia, evento, ciclo ni tarea, aunque denuncie otra persona.
  mensaje indica si se tomaron medidas; medidasTomadas refleja la resolución
  histórica, no promete la visibilidad actual.
- 401 sin sesión, 403 sin permisos administrativos, 404 contenido no disponible,
  400 solicitud inválida, 409 conflicto de versiones o transición administrativa.

Para un contenido cerrado ya revisado se admite la confirmación sin revelar su
texto incluso si ahora está oculto. Para registrar una denuncia nueva se exige
contenido visible y activo, incluida la publicación y el principal del hilo.
No se crean denuncias nuevas sobre contenido eliminado u oculto.

## Agrupación y ciclos

Un incidente por publicación o comentario/respuesta, con índices únicos parciales.
Una denuncia por (incidente, ciclo, denunciante), también con restricción única SQL.
Si el contenido cambia después del cierre, la siguiente denuncia válida reabre
el mismo expediente e incrementa ciclo. El mismo usuario puede denunciar en el
nuevo ciclo. Denuncias y eventos de los ciclos anteriores se conservan.

La huella SHA-256 incluye texto y, para publicaciones, fotografías y su orden.
Se compara contenido, no solamente @Version: ocultar/restaurar también incrementa
esa versión y no debe reabrir contenido ya revisado. Se conserva además la
versión exacta revisada. Un texto que vuelve a ser idéntico al revisado tiene la
misma huella y no crea otro ciclo.

Estados: ABIERTO -> EN_REVISION -> CERRADO; también puede cerrarse desde ABIERTO.
Solo una denuncia sobre contenido cambiado reabre CERRADO -> ABIERTO.
Resoluciones: INFRACCION_CONFIRMADA, SIN_INFRACCION, CONTENIDO_ELIMINADO.

## ADMIN

Todos los endpoints verifican ADMIN en seguridad y servicio.

- GET /api/admin/experiencias/incidentes?estado=ABIERTO&pagina=0&tamanio=20
- GET /api/admin/experiencias/incidentes/{id}
- GET /api/admin/experiencias/incidentes/{id}/denuncias?pagina=0&tamanio=20
- GET /api/admin/experiencias/incidentes/{id}/eventos?pagina=0&tamanio=20
- PATCH /api/admin/experiencias/incidentes/{id}

Los listados devuelven elementos, pagina, tamanio, haySiguiente y total.
Tamaño entre 1 y 50. La consulta del incidente incluye versiones, visibilidad
efectiva, eliminación, totales de denuncias y contenido actual; también admite
objetivos borrados lógicamente. Los eventos conservan texto, huella, versión,
ciclo, actor, origen, decisión y cambios de visibilidad. Solo ADMIN puede leer
denunciantes y evidencia. No se exponen correos, contraseñas ni datos de reserva.

Tomar revisión:

Los números de versión de los ejemplos son ilustrativos: usar siempre los valores
version y versionContenido devueltos por el último GET o PATCH del incidente.

```json
{"version":0,"versionContenido":3,"estado":"EN_REVISION"}
```

Cerrar y ocultar:

```json
{
  "version":1,
  "versionContenido":3,
  "estado":"CERRADO",
  "resolucion":"INFRACCION_CONFIRMADA",
  "oculto":true,
  "nota":"Motivo de la decisión administrativa"
}
```

El cierre exige resolución y nota no vacía. oculto es opcional: omitirlo conserva
la visibilidad. false restaura mediante la moderación existente. Cerrar sin
infracción no restaura automáticamente. Para objetivos eliminados solo se
permite cerrar con CONTENIDO_ELIMINADO y sin intentar cambiar visibilidad.
Restaurar un comentario no restaura su publicación o principal ocultos.

Reutiliza ModeracionExperienciaService, sin cambiar sus endpoints existentes.
Las ocultaciones/restauraciones por las rutas anteriores también se auditan,
incluso cuando todavía no hay incidente. Su historial se consulta por objetivo.
La decisión, visibilidad y auditoría se confirman en una misma transacción.
No hay ocultación automática por acumular denuncias ni cambios en notificaciones
o contadores sociales.

## Concurrencia y futura IA

Orden común: reserva -> publicación -> incidente. Los endpoints de denuncia,
moderación y gestión serializan sobre la misma publicación. La gestión exige
las versiones del incidente y del contenido y devuelve 409 si están obsoletas.
Las restricciones SQL garantizan agrupación y unicidad de denunciantes.

Los eventos son de solo inserción en el servicio, sin endpoints para editarlos
o borrarlos. Origen admite USUARIO, ADMIN, SISTEMA e IA; no hay integración de IA
ni decisiones automáticas. Una futura evaluación deberá añadir metadatos de
modelo/política y vincularse a huella y versión, sin hacerse pasar por denunciante.
No debe aplicarse una evaluación desactualizada a contenido modificado.

En el bloque 1 no se ejecutaron builds, pruebas, migraciones ni se modificó Angular.

## Bloque 2: reporte desde Angular

El menú de contenido ajeno reutiliza ConfirmacionModal con motivo obligatorio y
detalle opcional de hasta 1000 caracteres. Se conectan únicamente los POST públicos;
no hay centro ADMIN ni integración con IA. Las confirmaciones se muestran con
ToastService, sin crear notificaciones persistentes. Los envíos simultáneos se
bloquean por usuario y objetivo; no se almacenan resultados para impedir un ciclo
nuevo después de editar el contenido. El backend también rechaza denuncias propias.

Revisión estática del bloque 1: texto/fotografías diferentes pueden abrir un nuevo
ciclo desde CERRADO para contenido visible; ocultar/restaurar no altera la huella.
Las rutas PATCH anteriores llaman a AuditoriaModeracionExperienciaService dentro
de la transacción. Se registran sus nuevas acciones, sin reconstruir auditoría pasada.

La migración 20261021_experiencias_denuncias_incidentes.sql coincide con las tres
entidades: claves bigint, ciclos integer, banderas boolean, fechas Instant como
timestamp with time zone y enums STRING como varchar(32). Incluye medidas_tomadas
en incidentes y eventos, huellas varchar(64), evidencia/detalle varchar(1000),
las FK y restricciones de unicidad por objetivo y usuario/ciclo. Es compatible
con ddl-auto=validate después de aplicarla; no se ejecutó y no se cambió ddl-auto.
En este bloque solo se revisó código y SQL: no se ejecutaron builds ni pruebas.
