# Moderación de fotografías y vista protegida ADMIN

## Sanción

Umbral vigente de `imagen.umbralesGraves.sexual`: 0.80 inclusivo (antes 0.90).
El ajuste se aplica a futuras evaluaciones, sin reprocesar las históricas. Se mantienen
sexual=true, flagged=true, modalidad imagen, modelo admitido, cobertura, scores
válidos y comprobaciones de seguridad. No cambian umbrales textuales ni de
violencia. La categoría sexual de texto tampoco cambia.

Se reutiliza la ruta OpenAI de ocultación de publicación completa, cierre IA,
auditoría, motivo y un único aviso al autor. La sanción no elimina archivos;
las fotografías siguen en el almacén para evidencia y corrección ADMIN. Groq
no interviene en imágenes. Cambiar la regla cambia la huella global de política:
los trabajos incompatibles quedan sujetos a la invalidación vigente, sin backfill
ni reproceso de evaluaciones terminadas.

## Violencia no gráfica (evaluación #12)

La evaluación #12 contiene únicamente `violence=true` (0.2097177355), con
`violence/graphic=false` (0.0034975143) y las demás categorías desmarcadas.
La marca amplia de violencia puede incluir pesca recreativa; por sí sola no
justifica sanción ni revisión ADMIN en esta comunidad turística.

Para nuevas evaluaciones IMAGEN, una respuesta válida, coherente y con cobertura
completa cuya única marca sea `violence` se clasifica APROBADO. No se introduce
un umbral numérico sin evidencia. Cualquier otra marca mantiene su tratamiento:
`violence/graphic` exige revisión y solo bloquea con su regla grave existente
(marca y score >= 0.995, corroborados por `violence` marcada y score >= 0.97).
Sexual utiliza 0.80 con marca obligatoria. No cambian reglas textuales,
compuertas, vigencia, prioridad ADMIN, auditoría ni notificaciones de sanciones.
Respuestas inválidas, incompletas o fallidas nunca se aprueban por esta excepción.

La huella de política incorpora `imagen-violencia-no-grafica-v1` para distinguir
la nueva interpretación. No se reescribe ni reprocesa la evaluación histórica #12:
su decisión original REVISION y cualquier retención existente siguen disponibles
para corrección administrativa. Una aprobación visual tampoco restaura por sí
sola una publicación sancionada ni aprueba sus otros componentes.

## Vista previa y revelado

El listado ADMIN expone FotografiaAdminRespuesta con `protegida` por fotografía.
Se consulta su última evaluación IMAGEN por publicación, ID de foto y archivo
actual. Si está COMPLETADA y APROBADO, se muestra normalmente, incluso si conserva
`flagged=true` por violencia no gráfica o si otra fotografía requiere revisión.
Si existe una evaluación pendiente, fallida, en revisión o bloqueada, se protege
esa fotografía; no se propaga la protección a sus hermanas. Sin evaluación propia
se conserva el comportamiento de imagen normal, sin inventar una clasificación.
Fotos retiradas y señales exclusivamente textuales no disparan esta protección.
Restaurar una publicación no borra la evaluación/evidencia ni concede revelado
implícito de fotografías cuya decisión visual siga requiriendo protección.

GET `/api/admin/experiencias/{id}/fotos/{fotoId}` revalida la protección en backend.
Para una fotografía protegida devuelve un PNG nuevo, reducido a un mosaico de
hasta seis celdas en el lado largo y ampliado por vecino más próximo hasta 720 px,
con proporción conservada. No usa filtros CSS, no copia metadatos ni persiste
derivados. Se verifica el límite de 40 MP antes de decodificar con submuestreo.
Si no puede generarse la vista, falla la respuesta; jamás entrega el original
como fallback. Las respuestas mantienen no-store y nosniff.

Solo el botón explícito de ADMIN invoca POST
`/api/admin/experiencias/{id}/fotos/{fotoId}/revelar`. Se exige rol ADMIN tanto en
seguridad HTTP como en servicio, se bloquea la raíz, se comprueba la pertenencia
de la fotografía y se registra EVIDENCIA_REVELADA con actor, fecha, ID de foto,
huella y versión. No modifica estado, visibilidad o resolución. Si no se puede
auditar, no se entrega el original. Cada petición de revelado corresponde a un
acceso explícito, no a una nueva sanción ni una notificación al autor.

El blob original permanece separado de las miniaturas y se revoca al ocultarlo,
cerrar el visor, navegar a otra foto, recargar o destruir el componente. La recarga
descarta cachés locales anteriores. No se añaden enlaces públicos ni tokens en
URLs. Después de una revelación autorizada no es posible impedir que ADMIN
conserve lo que ya recibió; revocar el blob limpia la referencia de esta UI.

## Auditoría y despliegue

Se añade la acción EVIDENCIA_REVELADA al enum y a sus contratos/etiquetas Angular.
Se excluye expresamente de las consultas que otorgan prioridad a decisiones ADMIN:
mirar evidencia no autoriza, restaura o impide una sanción. Los eventos históricos
mantienen sus valores. Los reportes distinguen consulta de evidencia de resolución.

La tabla existente tiene un CHECK que enumera acciones. Se prepara
`sql/20261022_experiencias_evidencia_revelada.sql`, que amplía solo esa restricción,
sin tablas, columnas, backfill o cambios de filas. **No se ejecutó esta migración.**
Debe aplicarse al esquema antes de usar el nuevo revelado; de lo contrario la
auditoría será rechazada y el original no se entregará. Verificar el nombre del
CHECK si el esquema desplegado difiere de las migraciones del repositorio.
Desplegar backend y clientes compatibles antes de generar el evento nuevo; una
instancia antigua no conoce su enum. Hibernate update no sustituye esta revisión
de compatibilidad del CHECK. No se afirma que la JVM actual haya cargado el cambio.

Revisión estática de rutas, autorización, contratos, llamadas y diff. Sin builds,
pruebas, llamadas IA, cambios de configuración o datos, ni eliminación de archivos.
No se verificó visualmente el resultado en navegador. La cobertura de señales
depende del resultado real de OpenAI: una foto aún no evaluada no se declara
marcada por el mero hecho de haber sido subida.
