# Bloque 3.4: evaluaciones coordinadas en Angular ADMIN

Contrato leído: `docs/moderacion-admin-backend-bloque33.md`, contrastado con
ModeracionCoordinadaDtos.java y los modelos existentes. No se modificó backend.

## Integración

La pestaña IA del off-canvas consume únicamente
`GET /api/admin/experiencias/incidentes/{id}/evaluaciones-coordinadas`, con
pagina y tamanio. El servicio conserva su método anterior para compatibilidad,
pero la inspección ya no hace una segunda consulta al endpoint antiguo.

Se tipan LecturaCoordinada, EvaluacionCoordinadaDetalle, ContextualDetalle,
sus estados y categorías, respetando nulabilidad y nombres reales. La página
coordinada se conserva íntegra; el listado OpenAI se proyecta desde `inicial`,
sin recalcular decisiones. No se une información mediante solicitudes por fila.

## Presentación

- OpenAI: decisión inicial, modalidad, categorías marcadas en español, errores
  seguros y avisos de versión/historial. Puntuaciones y versiones siguen plegadas.
- Groq: estado, categoría traducida, explicación como texto, necesidad de revisión
  humana y decisión final registrada por SeaTour. Pendiente por cuota se muestra
  solo cuando el backend lo confirma; próximo intento cuando está registrado.
- Se conserva la distinción entre respuesta contextual y decisión inicial conservada
  por espera/error. Una respuesta ausente nunca se transforma en APROBADO.
- OBSOLETA, ADMIN_PRIORITARIO y versiones distintas llevan aviso de evidencia
  histórica/no vigente. BLOQUEADO se expresa como infracción señalada, sin atribuir
  sanción ADMIN ejecutada.
- Retención y visibilidad se leen de `visibilidad`; resolución y medidas de
  `administracion`. Ninguna se calcula a partir de una decisión IA.
- Cada evaluación inicial conserva todo su historial contextual: el registro
  más reciente aparece abierto; los anteriores plegados. Intentos, fallos, modelos,
  política, códigos y fechas exactas están en diagnóstico técnico plegado.
- El resumen superior corresponde al primer registro de la página cero y a su
  contextual más reciente, claramente identificado como resumen de esa evaluación,
  no como decisión agregada de toda una publicación.

## Carga y actualización

Carga bajo demanda al abrir la pestaña; sin polling. Se mantiene caché de páginas
mientras permanezcan el incidente y sus versiones. Volver a una página consultada
no hace otra solicitud. El snapshot de visibilidad/administración conserva la última
lectura HTTP, sin retroceder al snapshot de una página recuperada de caché.

Actualizar/Reintentar invalida las páginas y el resumen. Al cambiar de incidente,
versión de incidente o versión de contenido se cancela la petición, se invalida
la caché y se descartan respuestas tardías mediante el contador de contexto.
Destruir el componente cancela la lectura. Las acciones ADMIN existentes actualizan
el detalle y sus versiones, provocando esa invalidación; los conflictos ya recargan
el incidente. Una pestaña inactiva espera a activarse para volver a consultar.
La paginación conserva la página solicitada cuando sea posible y corrige una página
que haya quedado vacía. Errores usan mensajes, reintento y ToastService existentes.

## Límites

- El total/paginación cuenta evaluaciones iniciales, no registros Groq. El orden
  y el historial proceden del servidor; no se selecciona una decisión global.
- COMPLETADA y coincidencia de versiones no certifican por sí solas vigencia de
  huellas, configuración ni ausencia de una intervención ADMIN posterior. Se
  mantiene la resolución actual separada de los resultados registrados.
- Sin polling, cambios de trabajadores u otros administradores se consultan con
  Actualizar, al invalidarse por una acción local o al reabrir el incidente.
- Las páginas en caché representan su consulta anterior hasta Actualizar.
- El contrato no aporta hashes/latencia contextual; no se inventan ni se calcula
  latencia a partir del tiempo de cola.
- No se ejecutaron builds ni pruebas; queda pendiente verificación visual/en ejecución.

## Archivos modificados

Bajo `seatour-frontend-angular/src/app/`:

- `services/experiencias/experiencias-incidentes.models.ts`.
- `services/experiencias/experiencias-incidentes.service.ts`.
- `components/admin-moderacion/admin-moderacion-inspeccion.ts`.
- `components/admin-moderacion/admin-moderacion-inspeccion.html`.
- `components/admin-moderacion/admin-moderacion-detalle.html`.

Además, este documento. No se modificaron acciones, políticas, fotografías,
estilos generales, backend ni otros módulos.
