# Off-canvas: resumen IA y pestañas (6.2)

Las fotografías mantienen su plantilla, descargas autenticadas y comportamiento. `AdminModeracionInspeccion` separa su presentación de fotos (predeterminada) de la consulta IA mediante `seccion`. La instancia IA nunca solicita fotos; la de fotos ya no solicita evaluaciones. Cabecera, contenido del bloque 6.1 y acciones administrativas se mantienen.

Las pestañas internas Evaluación IA, Denuncias y Auditoría cargan al seleccionarse; IA es la pestaña inicial visible. Cada consulta tiene datos, error, carga, reintento y página independientes. Cambiar de pestaña no destruye los paneles ni repite consultas. Las páginas consultadas se guardan en memoria durante la apertura del incidente. No se precargan denuncias ni auditoría para completar el origen: se mantiene el aviso de origen no confirmado/incompleto del bloque 6.1.

Las acciones completadas invalidan las cachés de historiales y evaluaciones; se actualiza inmediatamente la pestaña activa y las demás vuelven a consultar al abrirlas. Se conserva la página solicitada, retrocediendo si ha quedado vacía. Cambiar de incidente o cerrar cancela las suscripciones, descarta las cachés y evita aplicar respuestas anteriores mediante cancelación y comprobación de contexto. No hay cambios en endpoints o DTO.

El resumen IA usa el primer registro de la página 0: el backend ordena por fecha de solicitud descendente y luego ID. Describe una evaluación concreta, no agrega todas las modalidades ni asume que sea vigente. Se conserva al navegar a otras páginas. Tras invalidar desde una página posterior, solicita consultar la primera página para reconstruirlo, sin lanzar una petición adicional automática. Su decisión se diferencia del estado administrativo y de la visibilidad.

Categorías, puntuaciones, versiones, intentos, IDs y metadatos completos de IA se conservan en Detalles técnicos, cerrado por defecto. Las categorías se ordenan sin mutar el DTO: marcadas primero y luego puntuación descendente. Los porcentajes tienen hasta dos decimales; los valores positivos menores de 0,01 % se indican como tales y se conserva el valor numérico original en el título y en el detalle accesible. No se interpretan como probabilidades de infracción ni se modifican umbrales.

Los registros de denuncias y auditoría conservan evidencia y operaciones existentes, con sus IDs, versiones y ciclos plegados. Las pestañas admiten teclado (flechas, Inicio/Fin), selección y paneles accesibles.

Limitaciones: caché local sin sincronización automática de cambios externos; Actualizar permite renovar datos. El resumen no representa todas las evaluaciones históricas ni sustituye la resolución ADMIN. Sin builds ni pruebas por indicación del usuario; pendiente validación visual y de interacción en navegador.
