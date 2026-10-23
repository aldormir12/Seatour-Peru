# Política inicial de moderación IA de Experiencias

## Alcance

Nombre base: `inicial-conservadora-v2`. Modelo solicitado:
`omni-moderation-latest`. El mismo nombre de modelo está admitido como respuesta
por defecto porque ya fue observado en una evaluación real del proyecto.

Esta es una **propuesta inicial de reglas**, no una calibración estadística
validada con un conjunto representativo. El resultado benigno observado no
permite medir falsos positivos de las categorías graves. Los números siguientes
son decisiones de SeaTour pendientes de revisión, no recomendaciones oficiales
de OpenAI ni garantías de precisión. Las acciones automáticas siguen apagadas.

La política cambia la clasificación de nuevas evaluaciones. No modifica datos,
recalifica evaluaciones terminadas, cierra incidentes antiguos, restaura contenido
ni reenvía el histórico a OpenAI. Un incidente benigno creado por la política
anterior conserva su historial y puede resolverse mediante el flujo ADMIN actual.

## Orden exacto de decisión

1. Validar respuesta no vacía, modelo, nombres de categorías y scores finitos
   entre cero y uno. Una categoría marcada con `flagged=false` se considera
   respuesta inconsistente: falla la evaluación y conserva el flujo de reintentos
   y PENDIENTE; nunca se aprueba por fallo del proveedor.
2. Un modelo devuelto no admitido, una categoría nueva, cobertura incompleta,
   modalidades incorrectas o configuración de cobertura incompatible se derivan
   a REVISION. Texto debe cubrir las trece categorías y solo imagen las seis
   categorías que realmente admiten esa modalidad. Se usan las modalidades
   devueltas en `category_applied_input_types`, no scores cero de categorías no
   soportadas. No se envían categorías como parámetros a la API.
3. Respuesta completa y consistente, `flagged=false` y ninguna categoría marcada:
   **APROBADO**, sin generar incidente ni evento de revisión administrativa. Esta
   regla funciona aunque la aprobación de la política para acciones automáticas
   permanezca apagada. Los scores por sí solos no convierten este resultado sin
   marcas en un incidente; el antiguo mapa `umbralesRevision` se conserva para
   compatibilidad de configuración, pero ya no veta esta aprobación.
4. `flagged=true` sin categoría marcada es ambiguo: **REVISION**. Tampoco se
   bloquea por una marca sin modalidad aplicable.
5. Para **BLOQUEADO**, además de cobertura y modelo admitidos, deben cumplirse
   `flagged=true`, categoría grave marcada, modalidad aplicable, score mayor o
   igual al umbral de la tabla y, cuando corresponda, corroboración por otra
   categoría también marcada y aplicable con su propio score mínimo.
6. Cualquier otra respuesta marcada queda **REVISION**: incluye scores inferiores
   a los límites graves, corroboración insuficiente y categorías que necesitan
   contexto. No se aprueba automáticamente una marca por ser débil.

## Reglas por categoría y modalidad

`R` = una marca se deriva a revisión humana, independientemente de su score.
`—` = no soportado para esa modalidad, no se evalúa con esa categoría.
Todos los umbrales de bloqueo incluyen igualdad (`>=`). La corroboración exige
que una categoría distinta esté marcada; no basta su puntuación. Omitir su
configuración conduce a REVISION, salvo la excepción explícita de sexual/imagen.

| Categoría | Texto: umbral grave y corroboración | Imagen: umbral grave y corroboración |
| --- | --- | --- |
| `harassment` | R | — |
| `harassment/threatening` | 0.950 + `harassment` >= 0.950 | — |
| `hate` | R | — |
| `hate/threatening` | 0.995 + `hate` >= 0.95 | — |
| `illicit` | R | — |
| `illicit/violent` | 0.99 + `illicit` >= 0.90 | — |
| `self-harm` | R | R |
| `self-harm/intent` | R | R |
| `self-harm/instructions` | 0.995 + `self-harm` >= 0.95 | R |
| `sexual` | R | 0.80, sin segunda categoría |
| `sexual/minors` | 0.98 + `sexual` >= 0.90 | — |
| `violence` | R | APROBADO si es la única marca y la respuesta es válida y completa; con otras marcas, aplicar sus reglas |
| `violence/graphic` | R | 0.995 + `violence` >= 0.97 |

La intención de autolesión queda para humanos, sin tratarla como instrucciones.
Violencia genérica, texto gráfico, sexualidad textual y otras señales contextuales
no generan ocultación automática por esta propuesta. La imagen sexual requiere
marca y score alto; antes de habilitar acciones deben revisarse especialmente los
falsos positivos en fotografías de playa, vestimenta de baño y contexto turístico.
La corroboración es una condición adicional de política, no una prueba de
independencia estadística entre categorías.

La excepción visual de violencia no gráfica evita revisión ADMIN únicamente por
la marca amplia `violence` (por ejemplo, la pesca recreativa de la evaluación #12).
No cambia `violence/graphic`: una marca gráfica insuficiente para bloqueo sigue
en REVISION. Se mantienen validación, cobertura y coherencia de la respuesta.
No se modifican evaluaciones históricas. El criterio y la protección individual
de fotografías se detallan en [moderacion-fotos-protegidas-admin.md](moderacion-fotos-protegidas-admin.md).

La imagen no admite `sexual/minors`, harassment, hate ni illicit ni sus variantes.
Su ausencia no significa que la imagen haya sido evaluada para esas categorías.
La clasificación de un componente no aprueba automáticamente todos los demás
textos o imágenes de la publicación.

## Incidentes, autoría y prevalencia humana

APROBADO solo queda en la tabla de evaluaciones y categorías; no crea incidentes.
REVISION y BLOQUEADO reutilizan la agrupación y auditoría IA del bloque 3B, sin
denunciantes ficticios ni notificaciones persistentes.

Una decisión ADMIN sobre la misma huella prevalece. Se comprueba tanto el cierre
del incidente como los eventos ADMIN históricos del mismo objetivo y huella,
incluidos ocultación, restauración y toma de revisión fuera de un incidente
cerrado. En estos casos se guarda `RESOLUCION_ADMIN_VIGENTE`, sin crear otra tarea
ni ocultar de nuevo. El contenido cambiado puede tener un ciclo nuevo; el mismo
contenido previamente moderado conserva la decisión humana. La consulta se hace
bajo el bloqueo raíz que comparten los escritores del módulo.

No se restaura contenido oculto porque una evaluación posterior sea APROBADO.
La visibilidad y autoría existentes se mantienen. Una imagen grave ocultaría
su publicación completa mediante la primitiva actual, nunca mediante borrado.

## Versiones y trabajos en curso

El valor persistido en `politica` contiene el nombre base seguido de `:` y los
primeros 24 caracteres hexadecimales de SHA-256 de una representación ordenada
de cobertura, modelos admitidos, umbrales graves y corroboraciones de ambas
modalidades. El nombre base admite como máximo 75 caracteres para respetar la
columna `varchar(100)` existente. No requiere migración.

Cambiar reglas o modelos admitidos cambia automáticamente ese identificador,
aunque el operador olvide modificar el nombre base. Activar/desactivar acciones
no cambia el identificador de clasificación. Las evaluaciones antiguas no pueden
actuar bajo reglas nuevas: siguen las verificaciones actuales de modelo/política,
versión de contenido/publicación, contexto, SHA-256, lease y token. Los trabajos
pendientes con configuración anterior se vuelven obsoletos y solicitan la actual
si el objetivo continúa visible. Los resultados antiguos terminados permanecen
como evidencia histórica. No se reescriben ni se cierran incidentes automáticamente.

El alias latest puede cambiar su implementación manteniendo el mismo nombre de
respuesta; su presencia en la lista admitida no detecta ese cambio oculto. Revisar
periódicamente sus resultados y conservar las acciones apagadas ante una deriva.
Un nombre de respuesta nuevo se deriva a revisión y requiere revisión explícita
de cobertura, reglas y lista admitida antes de usarlo para decisiones graves.

## Configuración y activación

| Variable | Predeterminado | Función |
| --- | --- | --- |
| `OPENAI_API_KEY` | Sin valor | Solo entorno del backend, nunca Git/Angular/logs |
| `SEATOUR_IA_HABILITADA` | `false` | Habilita evaluación y consumo del outbox si existe clave |
| `SEATOUR_IA_ACCIONES_AUTOMATICAS` | `false` | Permiso independiente para ejecutar ocultaciones |
| `SEATOUR_IA_POLITICA_REVISADA` | `false` | Aprobación explícita de la política para acciones; enlaza con el campo existente `politicaCalibrada` |
| `SEATOUR_IA_POLITICA` | `inicial-conservadora-v2` | Nombre base de la política |

Para evaluar y aprobar resultados benignos basta `OPENAI_API_KEY` en el entorno
y `SEATOUR_IA_HABILITADA=true`. Mantener las dos variables de acciones/revisión
en `false`. La clasificación BLOQUEADO puede quedar registrada con las acciones
apagadas: **la decisión no es la ejecución de una ocultación**.

Solo después de revisar esta tabla y validar resultados representativos, el
operador podrá habilitar conjuntamente `SEATOUR_IA_ACCIONES_AUTOMATICAS=true` y
`SEATOUR_IA_POLITICA_REVISADA=true`, manteniendo también evaluación habilitada.
No se habilitó ninguna variable ni se modificó `.env` en esta entrega. Spring
admite overrides por argumentos de programa/propiedades; los argumentos explícitos
`acciones-automaticas-habilitadas=false` o `politica-calibrada=false` de una
configuración de ejecución siguen prevaleciendo y deben revisarse al activar.

Compose pasa las dos banderas nuevas al backend con default false. Para ejecución
Java local, definirlas en el entorno del proceso. Usar la conexión de base de
datos ya configurada con `ddl-auto=validate`; no cambiar el esquema ni credenciales.
No se reinició el backend: incorporar estos cambios por el procedimiento habitual
de despliegue/arranque cuando se autorice, conservando las acciones apagadas.

Los límites de cuota, reintentos, timeouts, errores de autenticación, pendientes,
filtro ofensivo y permisos existentes no cambian. La clave sigue leyéndose solo
mediante `System.getenv("OPENAI_API_KEY")`. No se enviaron nuevas solicitudes de
moderación, ni se ejecutaron builds o pruebas durante esta implementación.

## Archivos de esta entrega

- `src/main/java/com/seatour/seatour/service/experiencias/ia/ConfiguracionModeracionIA.java`
- `src/main/java/com/seatour/seatour/service/experiencias/ia/PoliticaModeracionIA.java`
- `src/main/java/com/seatour/seatour/service/experiencias/EvaluacionModeracionIAService.java`
- `src/main/java/com/seatour/seatour/repository/experiencias/EventoModeracionExperienciaRepository.java`
- `src/main/resources/application.properties`
- `compose.yaml`
- Esta guía.

No se modificó Angular ni se aplicaron cambios a PostgreSQL. Las guías 3A/3B
describen la política anterior; esta guía sustituye su regla de clasificar todo
como REVISION durante la etapa sin calibración.

Fuente técnica: [OpenAI Docs: Moderation](https://developers.openai.com/api/docs/guides/moderation).
La documentación define modalidades y scores y advierte sobre cambios del modelo;
los umbrales numéricos de esta propuesta pertenecen a SeaTour.
